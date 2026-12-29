import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction


logger = logging.getLogger(__name__)


def user_channel_group(user_id):
    return f"user_{user_id}"


def broadcast_personal_message(message):
    sender_id = message.sender_id
    receiver_id = message.receiver_id
    message_id = message.pk

    def publish():
        try:
            channel_layer = get_channel_layer()

            for user_id in {sender_id, receiver_id}:
                async_to_sync(channel_layer.group_send)(
                    user_channel_group(user_id),
                    {
                        "type": "personal.message",
                        "message_id": message_id,
                    },
                )

        except Exception:
            logger.exception(
                "Personal message broadcast failed."
            )

    transaction.on_commit(publish)

def broadcast_group_message(message):
    message_id = message.pk
    group_id = message.group_id

    def publish():
        try:
            from .models import ChatGroup

            channel_layer = get_channel_layer()

            member_ids = ChatGroup.objects.filter(
                pk=group_id
            ).values_list("members__id", flat=True)

            for user_id in set(member_ids):
                if user_id is None:
                    continue

                async_to_sync(channel_layer.group_send)(
                    user_channel_group(user_id),
                    {
                        "type": "group.message",
                        "message_id": message_id,
                    },
                )

        except Exception:
            logger.exception(
                "Group message broadcast failed."
            )

    transaction.on_commit(publish)

async def broadcast_presence(user_id, is_online):
    from channels.db import database_sync_to_async
    from django.contrib.auth import get_user_model
    from friendships.services import get_friends

    @database_sync_to_async
    def get_friend_ids():
        User = get_user_model()
        user = User.objects.get(pk=user_id)

        return list(
            get_friends(user)
            .filter(is_active=True)
            .values_list("id", flat=True)
        )

    try:
        friend_ids = await get_friend_ids()
        channel_layer = get_channel_layer()

        for friend_id in friend_ids:
            await channel_layer.group_send(
                user_channel_group(friend_id),
                {
                    "type": "presence.update",
                    "user_id": user_id,
                    "is_online": is_online,
                },
            )

    except Exception:
        logger.exception(
            "Presence broadcasting failed."
        )

def broadcast_personal_receipt(
    message_id, sender_id, receiver_id
):
    def publish():
        try:
            channel_layer = get_channel_layer()

            for user_id in {sender_id, receiver_id}:
                async_to_sync(channel_layer.group_send)(
                    user_channel_group(user_id),
                    {
                        "type": "personal.receipt",
                        "message_id": message_id,
                    },
                )

        except Exception:
            logger.exception(
                "Personal receipt broadcast failed."
            )

    transaction.on_commit(publish)

def broadcast_friendship_update(user_ids):
    recipients = set(user_ids)

    def publish():
        try:
            channel_layer = get_channel_layer()
        except Exception:
            logger.exception("Channel layer unavailable.")
            return

        for user_id in recipients:
            if user_id is None:
                continue

            try:
                async_to_sync(channel_layer.group_send)(
                    user_channel_group(user_id),
                    {
                        "type": "friendship.update",
                    },
                )
            except Exception:
                logger.exception(
                    "Friendship update failed for user %s.",
                    user_id,
                )

    transaction.on_commit(publish)