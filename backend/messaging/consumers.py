import asyncio
import logging
import time

from channels.exceptions import ChannelFull

from django.conf import settings
from redis.exceptions import RedisError
from django.utils import timezone
from .events import broadcast_personal_receipt

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from rest_framework_simplejwt.authentication import JWTAuthentication
from django.db.models import Q
from django.contrib.auth import get_user_model

from friendships.services import are_friends, get_friends
from .models import PersonalMessage, GroupMessage, ChatGroup
from .serializers import (
    PersonalMessageSerializer,
    GroupMessageSerializer,
)
from .events import (
    user_channel_group,
    broadcast_presence,
)
from .presence import (
    register_connection,
    unregister_connection,
    renew_connection,
    activity_states,
    record_activity,
)


logger = logging.getLogger(__name__)


class ChatConsumer(AsyncJsonWebsocketConsumer):

    async def connect(self):
        self.user = None
        self.token_expiry = None
        self.user_group = None
        self.presence_registered = False
        self.heartbeat_task = None

        await self.accept()

        self.auth_timeout_task = asyncio.create_task(
            self.authentication_timeout()
        )

    async def authentication_timeout(self):
        await asyncio.sleep(10)

        if self.user is None:
            await self.close(code=4401)

    @database_sync_to_async
    def authenticate_token(self, raw_token):
        authentication = JWTAuthentication()

        validated_token = authentication.get_validated_token(
            raw_token
        )

        user = authentication.get_user(validated_token)

        if not user.is_active:
            return None, None

        return user, validated_token["exp"]

    async def receive_json(self, content, **kwargs):
        if not isinstance(content, dict):
            await self.close(code=4400)
            return

        if self.user is None:
            if content.get("type") != "authenticate":
                await self.close(code=4401)
                return

            token = content.get("token")

            if not isinstance(token, str) or not token:
                await self.close(code=4401)
                return

            try:
                user, expiry = await self.authenticate_token(
                    token
                )
            except Exception:
                await self.close(code=4401)
                return

            if user is None or expiry <= time.time():
                await self.close(code=4401)
                return

            self.user = user
            self.token_expiry = expiry
            self.auth_timeout_task.cancel()
            self.user_group = user_channel_group(user.pk)

            await self.channel_layer.group_add(
                self.user_group,
                self.channel_name
            )

            try:
                before = (await asyncio.to_thread(activity_states, [user.pk]))[user.pk]
                await asyncio.to_thread(
                    register_connection,
                    user.pk,
                    self.channel_name,
                )
            except RedisError:
                logger.exception("Presence registration failed.")
                await self.close(code=1011)
                return

            self.presence_registered = True

            self.activity_client = content.get("activity") is True
            self.chat_active = False
            self.signing_out = False
            self.away_task = None
            await self.set_activity(content.get("away") is not True, previous=before)

            self.expiry_task = asyncio.create_task(
                self.close_on_expiry()
            )
            self.heartbeat_task = asyncio.create_task(
                self.presence_heartbeat()
            )

            await self.send_json({
                "type": "authenticated",
                "user_id": user.id,
                "username": user.username,
            })

            presence = await self.get_presence_snapshot()

            await self.send_json({
                "type": "presence_snapshot",
                "users": presence,
            })

            return

        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return

        if content.get("type") == "signing_out":
            self.signing_out = True
            await self.close(code=1000)
            return

        if content.get("type") == "chat_activity":
            if content.get("active") is True:
                if self.away_task:
                    self.away_task.cancel()
                    self.away_task = None
                if not self.chat_active:
                    await self.set_activity(True)
            elif content.get("active") is False and self.chat_active and not self.away_task:
                self.away_task = asyncio.create_task(self.expire_activity())
            return

        if content.get("type") == "ping":
            await self.send_json({
                "type": "pong",
            })
            return

        if content.get("type") == "typing":
            await self.handle_typing(content)
            return

        if content.get("type") == "delivery_ack":
            message_id = content.get("message_id")

            if (
                type(message_id) is int
                and 0 < message_id <= 9223372036854775807
            ):
                await self.acknowledge_delivery(message_id)

            return

    @database_sync_to_async
    def typing_members(self, group_id, sender, recipient=None):
        # Check both endpoints again on delivery in case membership changed.
        group = ChatGroup.objects.filter(
            pk=group_id, members__pk=sender, members__is_active=True,
            members__show_online_status=True
        )
        if recipient is not None:
            return group.filter(members__pk=recipient, members__is_active=True, members__show_online_status=True).exists()
        return list(get_user_model().objects.filter(
            chat_groups__in=group, is_active=True, show_online_status=True
        ).exclude(pk=sender).values_list("pk", flat=True))

    async def handle_typing(self, content):
        from uuid import uuid4

        group = content.get("group_id")
        target = group if group is not None else content.get("receiver_id")
        active = content.get("is_typing")
        if (type(target) is not int or not 0 < target <= 9223372036854775807
                or type(active) is not bool or (group is None and target == self.user.pk)):
            return
        key = (group, target)
        now = time.monotonic()
        if active:
            if getattr(self, "typing_target", None) == key and now - getattr(self, "last_typing_start", float("-inf")) < 0.25:
                return
            self.last_typing_start = now
        elif getattr(self, "typing_target", None) != key:
            return

        if group is not None:
            recipients = await self.typing_members(group, self.user.pk)
        elif await self.can_view_presence(target):
            recipients = [target]
        else:
            return
        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return
        if not hasattr(self, "typing_source"):
            self.typing_source = uuid4().hex
        self.typing_target = key if active else None
        event = {
            "type": "typing.update", "user_id": self.user.pk,
            "is_typing": active, "source": self.typing_source,
            "expires_at": time.time() + 3,
        }
        if group is not None:
            event["group_id"] = group
        try:
            for start in range(0, len(recipients), 16):
                await asyncio.gather(*(
                    self.channel_layer.group_send(user_channel_group(uid), event)
                    for uid in recipients[start:start + 16]
                ))
        except (RedisError, ChannelFull):
            logger.exception("Typing broadcast failed.")

    async def typing_update(self, event):
        if self.user is None:
            return
        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return
        if event["expires_at"] <= time.time():
            return
        group = event.get("group_id")
        if group is not None:
            if not await self.typing_members(group, event["user_id"], self.user.pk):
                return
        elif not await self.can_view_presence(event["user_id"]):
            return
        await self.send_json({
            "type": "typing_update", "user_id": event["user_id"],
            "is_typing": event["is_typing"], "source": event["source"],
            **({"group_id": group} if group is not None else {}),
        })

    @database_sync_to_async
    def acknowledge_delivery(self, message_id):

        from django.db import transaction

        with transaction.atomic():

            message = PersonalMessage.objects.filter(
                pk=message_id,
                receiver_id=self.user.pk,
                sender__is_active=True,
                receiver__is_active=True,
                deleted_for_everyone_at__isnull=True,
            ).exclude(
                hidden_for=self.user
            ).select_related(
                "sender", "receiver"
            ).first()

            if message is None:
                return False

            if not are_friends(
                message.sender,
                message.receiver
            ):
                return False

            updated = PersonalMessage.objects.filter(
                pk=message.pk,
                receiver_id=self.user.pk,
                delivered_at__isnull=True,
                is_read=False,
                deleted_for_everyone_at__isnull=True,
            ).exclude(
                hidden_for=self.user
            ).update(
                delivered_at=timezone.now()
            )

            if updated:

                broadcast_personal_receipt(
                    message.pk,
                    message.sender_id,
                    message.receiver_id,
                )

            return bool(updated)

    async def personal_receipt(self, event):
        if self.user is None:
            return

        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return

        message = await self.get_authorized_personal_message(
            event["message_id"]
        )

        if message is not None:
            await self.send_json({
                "type": "personal_receipt",
                "message_id": message["id"],
                "is_delivered": message["is_delivered"],
                "is_read": message["is_read"],
            })

    @database_sync_to_async
    def get_authorized_personal_message(self, message_id):
        message = PersonalMessage.objects.filter(
            Q(sender_id=self.user.pk)
            | Q(receiver_id=self.user.pk),
            pk=message_id,
            sender__is_active=True,
            receiver__is_active=True,
        ).select_related(
            "sender", "receiver"
        ).first()

        if message is None:
            return None

        if not are_friends(
            message.sender,
            message.receiver
        ):
            return None

        return dict(
            PersonalMessageSerializer(
                message,
                context={"viewer": self.user}
            ).data
        )

    async def personal_message(self, event):
        if self.user is None:
            return

        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return

        message = await self.get_authorized_personal_message(
            event["message_id"]
        )

        if message is not None:
            await self.send_json({
                "type": "personal_message",
                "message": message,
            })

    @database_sync_to_async
    def get_authorized_group_message(self, message_id):
        message = GroupMessage.objects.filter(
            pk=message_id,
            group__members__id=self.user.pk,
            group__members__is_active=True,
            sender__is_active=True,
        ).select_related(
            "sender", "group"
        ).first()

        if message is None:
            return None

        return dict(
            GroupMessageSerializer(
                message,
                context={"viewer": self.user}
            ).data
        )

    async def group_message(self, event):
        if self.user is None:
            return

        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return

        message = await self.get_authorized_group_message(
            event["message_id"]
        )

        if message is not None:
            await self.send_json({
                "type": "group_message",
                "message": message,
            })

    async def message_action(self, event):
        if self.user is None:
            return

        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return

        kind = event.get("kind")
        message_id = event.get("message_id")

        if kind == "personal":

            message = await self.get_authorized_personal_message(
                message_id
            )

        elif kind == "group":

            message = await self.get_authorized_group_message(
                message_id
            )

        else:
            return

        if message is not None:

            await self.send_json({
                "type": "message_action",
                "kind": kind,
                "message": message,
            })

    @database_sync_to_async
    def get_presence_snapshot(self):

        friends = get_friends(self.user).filter(
            is_active=True,
            show_online_status=True
        )

        friends = list(friends)
        states = activity_states([friend.id for friend in friends])
        return [
            {
                "user_id": friend.id,
                "is_online": states[friend.id],
            }
            for friend in friends
        ]

    @database_sync_to_async
    def can_view_presence(self, user_id):

        User = get_user_model()

        if not User.objects.filter(
            pk=self.user.pk,
            is_active=True
        ).exists():
            return False

        target = User.objects.filter(
            pk=user_id,
            is_active=True,
            show_online_status=True
        ).first()

        if target is None:
            return False

        return are_friends(self.user, target)

    async def presence_update(self, event):
        if self.user is None:
            return

        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return

        if not await self.can_view_presence(
            event["user_id"]
        ):
            return

        await self.send_json({
            "type": "presence_update",
            "user_id": event["user_id"],
            "is_online": event["is_online"],
        })

    async def expire_activity(self):
        await asyncio.sleep(getattr(settings, "CHAT_AWAY_SECONDS", 120))
        await self.channel_layer.send(self.channel_name, {"type": "chat.idle"})

    async def chat_idle(self, event):
        if self.away_task and self.presence_registered:
            self.away_task = None
            await self.set_activity(False)

    async def set_activity(self, active, previous=..., disconnect=False):
        uid = self.user.pk
        def change():
            prior = activity_states([uid])[uid] if previous is ... else previous
            logout = self.signing_out or not self.activity_client
            record_activity(uid, self.channel_name, active, disconnect, logout)
            state = activity_states([uid])[uid]
            return prior, state

        previous, state = await asyncio.to_thread(change)
        self.chat_active = active
        if previous != state:
            await broadcast_presence(uid, state)

    async def presence_heartbeat(self):
        while self.presence_registered:
            await asyncio.sleep(
                settings.PRESENCE_HEARTBEAT_INTERVAL
            )

            if not self.presence_registered:
                return

            if time.time() >= self.token_expiry:
                await self.close(code=4401)
                return

            try:
                if not self.chat_active:
                    await asyncio.to_thread(record_activity, self.user.pk, self.channel_name, False)
                renewed = await asyncio.to_thread(
                    renew_connection,
                    self.user.pk,
                    self.channel_name,
                )
            except RedisError:
                logger.exception("Presence heartbeat failed.")
                await self.close(code=1011)
                return

            if not renewed:
                await self.close(code=1011)
                return

            try:
                await self.channel_layer.send(
                    self.channel_name,
                    {"type": "presence.refresh"},
                )

            except ChannelFull:
                continue

            except RedisError:
                logger.exception("Presence synchronization failed.")
                await self.close(code=1011)
                return

    async def presence_refresh(self, event):
        if self.user is None or not self.presence_registered:
            return

        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return

        try:
            presence = await self.get_presence_snapshot()

        except RedisError:
            logger.exception("Presence snapshot failed.")
            await self.close(code=1011)
            return

        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return

        await self.send_json({
            "type": "presence_snapshot",
            "users": presence,
        })       

    async def friendship_update(self, event):
        if self.user is None:
            return

        await self.send_json({
            "type": "friendship_update",
        })

    async def close_on_expiry(self):
        remaining = max(
            0, self.token_expiry - time.time()
        )

        await asyncio.sleep(remaining)
        await self.close(code=4401)

    async def disconnect(self, close_code):
        tasks = []

        for task_name in (
            "auth_timeout_task",
            "expiry_task",
            "heartbeat_task",
            "away_task",
        ):
            task = getattr(self, task_name, None)

            if task is not None:
                task.cancel()
                tasks.append(task)

        if tasks:
            await asyncio.gather(
                *tasks,
                return_exceptions=True,
            )

        try:
            if self.presence_registered and self.user is not None:
                self.presence_registered = False

                before = (await asyncio.to_thread(activity_states, [self.user.pk]))[self.user.pk]
                await asyncio.to_thread(
                    unregister_connection,
                    self.user.pk,
                    self.channel_name,
                )

                await self.set_activity(False, previous=before, disconnect=True)

        except RedisError:
            logger.exception("Presence cleanup failed.")

        finally:
            if self.user_group is not None:
                try:
                    await self.channel_layer.group_discard(
                        self.user_group,
                        self.channel_name,
                    )
                except RedisError:
                    logger.exception("Channel cleanup failed.")