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
from .models import PersonalMessage, GroupMessage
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
    get_online_user_ids,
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
                became_online = await asyncio.to_thread(
                    register_connection,
                    user.pk,
                    self.channel_name,
                )
            except RedisError:
                logger.exception("Presence registration failed.")
                await self.close(code=1011)
                return

            self.presence_registered = True

            if became_online:
                await broadcast_presence(
                    user.pk,
                    True
                )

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

    async def handle_typing(self, content):
        from uuid import uuid4

        receiver_id = content.get("receiver_id")
        is_typing = content.get("is_typing")

        if (
            type(receiver_id) is not int
            or receiver_id <= 0
            or receiver_id == self.user.pk
            or type(is_typing) is not bool
        ):
            return

        now = time.monotonic()

        if is_typing:
            last_sent = getattr(
                self, "last_typing_start", float("-inf")
            )

            if now - last_sent < 1:
                return

            self.last_typing_start = now

        elif getattr(self, "typing_target", None) != receiver_id:
            return

        if not await self.can_view_presence(receiver_id):
            return

        if time.time() >= self.token_expiry:
            await self.close(code=4401)
            return

        if not hasattr(self, "typing_source"):
            self.typing_source = uuid4().hex

        self.typing_target = receiver_id if is_typing else None

        try:
            await self.channel_layer.group_send(
                user_channel_group(receiver_id),
                {
                    "type": "typing.update",
                    "user_id": self.user.pk,
                    "is_typing": is_typing,
                    "source": self.typing_source,
                    "expires_at": time.time() + 5,
                }
            )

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

        if not await self.can_view_presence(
            event["user_id"]
        ):
            return

        await self.send_json({
            "type": "typing_update",
            "user_id": event["user_id"],
            "is_typing": event["is_typing"],
            "source": event["source"],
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

        online_ids = get_online_user_ids()

        friends = get_friends(self.user).filter(
            is_active=True,
            show_online_status=True
        )

        return [
            {
                "user_id": friend.id,
                "is_online": friend.id in online_ids,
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

                became_offline = await asyncio.to_thread(
                    unregister_connection,
                    self.user.pk,
                    self.channel_name,
                )

                if became_offline:
                    await broadcast_presence(
                        self.user.pk,
                        False,
                    )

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