"""Private filesystem storage for chat media, never served via MEDIA_URL."""
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible


@deconstructible
class PrivateChatStorage(FileSystemStorage):
    """A migration-serializable storage backend for protected chat files."""

    def __init__(self):
        private_root = Path(
            getattr(
                settings,
                "CHAT_MEDIA_ROOT",
                Path(settings.BASE_DIR) / "private_chat_media",
            )
        ).resolve()

        public_root = getattr(settings, "MEDIA_ROOT", None)
        if public_root:
            public_root = Path(public_root).resolve()
            if (
                private_root == public_root
                or public_root in private_root.parents
                or private_root in public_root.parents
            ):
                raise ImproperlyConfigured(
                    "CHAT_MEDIA_ROOT must be separate from MEDIA_ROOT."
                )

        static_root = getattr(settings, "STATIC_ROOT", None)
        if static_root:
            static_root = Path(static_root).resolve()
            if (
                private_root == static_root
                or static_root in private_root.parents
                or private_root in static_root.parents
            ):
                raise ImproperlyConfigured(
                    "CHAT_MEDIA_ROOT must be separate from STATIC_ROOT."
                )

        super().__init__(
            location=str(private_root),
            file_permissions_mode=0o600,
            directory_permissions_mode=0o700,
        )

    def url(self, name):
        raise ValueError(
            "Chat media has no public URL. Use the authorized attachment endpoint."
        )


private_chat_storage = PrivateChatStorage()


def chat_attachment_path(instance, filename):
    """Use an opaque server-generated filename rather than a user-supplied name."""
    suffix = Path(filename).suffix.lower()
    if suffix not in {
        ".jpg", ".jpeg", ".png", ".webp",
        ".mp4", ".webm", ".m4a", ".ogg", ".opus", ".wav", ".mp3",
    }:
        suffix = ".bin"
    return f"attachments/{uuid4().hex}{suffix}"
