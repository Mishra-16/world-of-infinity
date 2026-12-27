from django.conf import settings
from django.utils.encoding import filepath_to_uri
from storages.backends.s3 import S3Storage


class ProfileStorage(S3Storage):
    """Store profile pictures in private Neon storage."""

    def url(self, name, *args, **kwargs):
        return (
            settings.MEDIA_URL.rstrip("/")
            + "/"
            + filepath_to_uri(name).lstrip("/")
        )