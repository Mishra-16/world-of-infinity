"""Authenticated access to private conversation attachments."""
from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from friendships.services import are_friends
from .models import PersonalMessage, GroupMessage

# The MIME type is determined by the backend validator, never by the browser.
EXTENSIONS = {
    "image": {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"},
    "audio": {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a"},
    "video": {"video/mp4": "mp4"},
}


class MessageAttachmentView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, kind, message_id):
        user = request.user
        if not user.is_active or not 0 < message_id <= 9223372036854775807:
            raise NotFound()

        if kind == "personal":
            query = PersonalMessage.objects.filter(
                Q(sender=user) | Q(receiver=user),
                sender__is_active=True, receiver__is_active=True,
            ).select_related("sender", "receiver")
        elif kind == "group":
            query = GroupMessage.objects.filter(group__members=user)
        else:
            raise NotFound()

        message = get_object_or_404(
            query.filter(deleted_for_everyone_at__isnull=True)
            .exclude(hidden_for=user).exclude(attachment=""),
            pk=message_id,
        )
        if kind == "personal" and not are_friends(message.sender, message.receiver):
            raise NotFound()

        extension = EXTENSIONS.get(message.attachment_kind, {}).get(
            message.attachment_mime
        )
        if not extension or not message.attachment:
            raise NotFound()

        try:
            file = message.attachment.open("rb")
        except OSError:
            raise NotFound() from None

        response = FileResponse(
            file, content_type=message.attachment_mime,
            as_attachment=False, filename=f"attachment.{extension}",
        )
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response
