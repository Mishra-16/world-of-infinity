import json
from datetime import timedelta
from functools import lru_cache
from pathlib import Path

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from friendships.services import are_friends, lock_users
from .events import logger, user_channel_group
from .models import (
    ChatGroup, PersonalMessage, GroupMessage,
    PersonalMessageReaction, GroupMessageReaction,
)
from .serializers import PersonalMessageSerializer, GroupMessageSerializer
from .services import validate_user, validate_group_member

EDIT_LIMIT = timedelta(minutes=15)
DELETE_LIMIT = timedelta(hours=1)


@lru_cache(maxsize=1)
def allowed_emojis():
    path = Path(__file__).with_name("emoji-catalog.json")
    with path.open(encoding="utf-8") as file:
        data = json.load(file)
    return {
        emoji
        for group in data["groups"].values()
        for emoji, _name in group
    }


class MessageActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(
        choices=["edit", "delete_me", "delete_everyone", "react"]
    )
    content = serializers.CharField(
        max_length=2000, allow_blank=True, required=False
    )
    emoji = serializers.CharField(
        max_length=32, allow_null=True, required=False,
        trim_whitespace=False,
    )

    def validate(self, data):
        if data["action"] == "edit" and "content" not in data:
            raise serializers.ValidationError("Enter a message.")
        if data["action"] == "react":
            if "emoji" not in data:
                raise serializers.ValidationError("Choose a reaction.")
            if data["emoji"] is not None and data["emoji"] not in allowed_emojis():
                raise serializers.ValidationError("Invalid emoji reaction.")
        return data


def lock_message(kind, message_id, user):
    if kind == "personal":
        query = PersonalMessage.objects.filter(
            Q(sender=user) | Q(receiver=user), pk=message_id
        )
        initial = get_object_or_404(query)
        lock_users(initial.sender_id, initial.receiver_id)
        message = get_object_or_404(
            query.select_for_update().select_related("sender", "receiver")
        )
        if not message.sender.is_active or not message.receiver.is_active:
            raise PermissionDenied("Inactive account.")
        if not are_friends(message.sender, message.receiver):
            raise PermissionDenied("Approved friendship required.")
        return message, PersonalMessageReaction, PersonalMessageSerializer

    if kind == "group":
        group_id = GroupMessage.objects.filter(
            pk=message_id, group__members=user
        ).values_list("group_id", flat=True).first()
        if group_id is None:
            raise NotFound()
        group = get_object_or_404(
            ChatGroup.objects.select_for_update(), pk=group_id
        )
        validate_group_member(user, group)
        message = get_object_or_404(
            GroupMessage.objects.select_for_update().select_related("sender"),
            pk=message_id, group=group
        )
        return message, GroupMessageReaction, GroupMessageSerializer

    raise NotFound()


def publish_action(kind, message, only_user_id=None):
    message_id = message.pk

    def publish():
        try:
            if only_user_id is not None:
                recipients = [only_user_id]
            elif kind == "personal":
                recipients = {message.sender_id, message.receiver_id}
            else:
                recipients = ChatGroup.objects.filter(
                    pk=message.group_id, members__is_active=True
                ).values_list("members__id", flat=True).distinct()

            layer = get_channel_layer()
            for user_id in recipients:
                async_to_sync(layer.group_send)(
                    user_channel_group(user_id),
                    {
                        "type": "message.action",
                        "kind": kind,
                        "message_id": message_id,
                    },
                )
        except Exception:
            logger.exception("Message action broadcast failed.")

    transaction.on_commit(publish)


class MessageActionView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, kind, message_id):
        validate_user(request.user)
        if not 0 < message_id <= 9223372036854775807:
            raise NotFound()

        payload = MessageActionSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        action = data["action"]
        user = request.user

        message, Reaction, Output = lock_message(kind, message_id, user)

        hidden = message.hidden_for.filter(pk=user.pk).exists()

        if action == "delete_me":
            if not hidden:
                message.hidden_for.add(user)
                message.action_version += 1
                message.save(update_fields=["action_version"])
                publish_action(kind, message, user.pk)

            return Response(Output(message, context={"viewer": user}).data)

        if hidden or message.deleted_for_everyone_at:
            raise ValidationError({"detail": "This message is no longer available."})

        now = timezone.now()
        age = now - message.created_at

        if action == "edit":
            if message.sender_id != user.pk or age >= EDIT_LIMIT:
                raise PermissionDenied("The edit period has expired or you are not the sender.")
            if not data["content"] and not message.attachment:
                raise ValidationError({"content": "Message cannot be empty."})
            if message.content == data["content"]:
                return Response(Output(message, context={"viewer": user}).data)
            message.content = data["content"]
            message.edited_at = now

        elif action == "delete_everyone":
            if message.sender_id != user.pk or age >= DELETE_LIMIT:
                raise PermissionDenied("The delete period has expired or you are not the sender.")
            message.deleted_for_everyone_at = now
            message.content = "This message was deleted."
            Reaction.objects.filter(message=message).delete()
            if message.attachment:
                storage = message.attachment.storage
                old_name = message.attachment.name
                message.attachment = ""
                message.attachment_kind = ""
                message.attachment_mime = ""
                message.attachment_size = 0
                transaction.on_commit(
                    lambda: storage.delete(old_name), robust=True
                )

        elif action == "react":
            if data["emoji"] is None:
                Reaction.objects.filter(message=message, user=user).delete()
            else:
                Reaction.objects.update_or_create(
                    message=message, user=user,
                    defaults={"emoji": data["emoji"]},
                )

        message.action_version += 1
        message.save(update_fields=[
            "content", "edited_at", "deleted_for_everyone_at", "action_version",
            "attachment", "attachment_kind", "attachment_mime", "attachment_size",
        ])
        publish_action(kind, message)

        return Response(Output(message, context={"viewer": user}).data)
