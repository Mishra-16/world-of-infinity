from django.db import transaction
from django.db.models import F

from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .message_actions import publish_action
from .pin_views import conversation_messages


class ConversationClearView(APIView):

    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, conversation_id, kind):

        user = request.user

        # Validate conversation access
        query = conversation_messages(
            user,
            kind,
            conversation_id,
            write=True
        )

        # Select messages visible to this user
        messages = list(
            query.exclude(hidden_for=user)
            .select_for_update()
            .only("id")
            .order_by("pk")
        )

        model = query.model

        field = model._meta.get_field("hidden_for")

        through = field.remote_field.through

        message_key = field.m2m_field_name() + "_id"
        user_key = field.m2m_reverse_field_name() + "_id"

        # Hide messages only for the requesting user
        through.objects.bulk_create(
            [
                through(**{
                    message_key: message.pk,
                    user_key: user.pk,
                })
                for message in messages
            ],
            batch_size=500
        )

        # Update message versions
        for offset in range(0, len(messages), 500):

            batch = messages[offset:offset + 500]

            model.objects.filter(
                pk__in=[
                    message.pk for message in batch
                ]
            ).update(
                action_version=F("action_version") + 1
            )

        # Synchronize the user's active sessions
        for message in messages:

            publish_action(
                kind,
                message,
                user.pk
            )

        cleared = list(
            query.filter(hidden_for=user)
            .order_by("pk")
            .values("id", "action_version")
        )

        return Response({
            "cleared_count": len(messages),
            "messages": cleared,
        })