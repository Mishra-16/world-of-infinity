from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from friendships.services import are_friends, lock_users
from .models import PersonalMessage, GroupMessage, ChatGroup
from .services import validate_user, validate_group_member


class PinPayload(serializers.Serializer):
    message_id = serializers.IntegerField(
        min_value=1, max_value=9223372036854775807
    )
    duration = serializers.ChoiceField(choices=["24h", "7d", "always"])


class UnpinPayload(serializers.Serializer):
    message_id = serializers.IntegerField(
        min_value=1, max_value=9223372036854775807
    )


def conversation_messages(user, kind, conversation_id, *, write=False):
    validate_user(user)
    if not 0 < conversation_id <= 9223372036854775807:
        raise NotFound()
    if kind == "personal":
        User = get_user_model()
        friend = get_object_or_404(User, pk=conversation_id, is_active=True)
        if user.pk == friend.pk:
            raise NotFound()
        if write:
            lock_users(user.pk, friend.pk)
        if not are_friends(user, friend):
            raise PermissionDenied("Approved friendship required.")
        return PersonalMessage.objects.filter(
            Q(sender=user, receiver=friend) |
            Q(sender=friend, receiver=user)
        )
    if kind == "group":
        groups = ChatGroup.objects.all()
        if write:
            groups = groups.select_for_update()
        group = get_object_or_404(groups, pk=conversation_id)
        validate_group_member(user, group)
        return GroupMessage.objects.filter(group=group)
    raise NotFound()


def current_pin(query, user):
    message = (
        query.filter(
            pinned_at__isnull=False,
            deleted_for_everyone_at__isnull=True,
        )
        .filter(Q(pinned_until__isnull=True) | Q(pinned_until__gt=timezone.now()))
        .exclude(hidden_for=user)
        .select_related("sender")
        .order_by("-pinned_at", "-pk")
        .first()
    )
    if message is None:
        return {"pin": None}
    return {"pin": {
        "message_id": message.pk,
        "sender_id": message.sender_id,
        "sender": message.sender.username,
        "content": message.content or {
            "image": "Photo", "audio": "Voice message", "video": "Video",
        }.get(message.attachment_kind, ""),
        "attachment_kind": message.attachment_kind,
        "expires_at": message.pinned_until,
    }}


class ConversationPinView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, conversation_id, kind):
        query = conversation_messages(request.user, kind, conversation_id)
        return Response(current_pin(query, request.user))

    @transaction.atomic
    def post(self, request, conversation_id, kind):
        serializer = PinPayload(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        query = conversation_messages(
            request.user, kind, conversation_id, write=True
        )
        target = get_object_or_404(
            query.filter(deleted_for_everyone_at__isnull=True)
            .exclude(hidden_for=request.user)
            .select_for_update(),
            pk=data["message_id"],
        )
        now = timezone.now()
        until = {
            "24h": now + timedelta(hours=24),
            "7d": now + timedelta(days=7),
            "always": None,
        }[data["duration"]]
        query.filter(pinned_at__isnull=False).exclude(pk=target.pk).update(
            pinned_at=None, pinned_until=None
        )
        target.pinned_at = now
        target.pinned_until = until
        target.save(update_fields=["pinned_at", "pinned_until"])
        return Response(current_pin(query, request.user))

    @transaction.atomic
    def delete(self, request, conversation_id, kind):
        serializer = UnpinPayload(data=request.data)
        serializer.is_valid(raise_exception=True)
        query = conversation_messages(
            request.user, kind, conversation_id, write=True
        )
        # An old client's unpin must not remove a newly pinned message.
        query.filter(pk=serializer.validated_data["message_id"]).update(
            pinned_at=None, pinned_until=None
        )
        return Response(current_pin(query, request.user))
