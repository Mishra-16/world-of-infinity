from pathlib import Path

from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from django.core.files.storage import default_storage
from django.http import FileResponse, Http404, HttpResponse
from django.views.decorators.http import require_safe

from botocore.exceptions import ClientError


# Supported public profile image formats

IMAGE_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".avif": "image/avif",
}


# Serve public profile pictures only

@require_safe
def public_profile_picture(request, filename):

    if (
        not filename
        or "/" in filename
        or "\\" in filename
        or "\x00" in filename
        or filename in {".", ".."}
    ):
        raise Http404("Image not found.")

    content_type = IMAGE_TYPES.get(
        Path(filename).suffix.lower()
    )

    if not content_type:
        raise Http404("Image not found.")

    try:

        # Neon Object Storage

        if settings.USE_NEON_STORAGE:

            file_name = f"profile_pictures/{filename}"

            image_file = default_storage.open(
                file_name,
                "rb",
            )

        # Local filesystem storage

        else:

            public_root = Path(
                settings.MEDIA_ROOT
            ).resolve()

            profile_root = (
                public_root / "profile_pictures"
            ).resolve()

            private_root = Path(
                settings.CHAT_MEDIA_ROOT
            ).resolve()

            image_path = (
                profile_root / filename
            ).resolve()

            if (
                not profile_root.is_relative_to(public_root)
                or profile_root == public_root
                or not image_path.is_relative_to(profile_root)
                or image_path.is_relative_to(private_root)
                or not image_path.is_file()
            ):
                raise Http404("Image not found.")

            image_file = image_path.open("rb")

        response = FileResponse(
            image_file,
            content_type=content_type,
        )

        response["X-Content-Type-Options"] = "nosniff"

        response["Cache-Control"] = "private, max-age=300"
        return response

    except ClientError as error:

        code = error.response.get(
            "Error", {}
        ).get("Code")

        if code in {"404", "NoSuchKey", "NotFound"}:
            raise Http404("Image not found.") from None

        raise

    except (FileNotFoundError, ValueError):
        raise Http404("Image not found.") from None


@require_safe
def ready(request):
    # A public wake-up request must never consume a login attempt.
    return HttpResponse(status=204, headers={"Cache-Control": "no-store"})


# Application URLs

urlpatterns = [

    path("api/ready/", ready),
    path("admin/", admin.site.urls),

    path("api/auth/", include("accounts.urls")),

    path(
        "api/friendships/",
        include("friendships.urls"),
    ),

    path(
        "api/messaging/",
        include("messaging.urls"),
    ),

    path(
        "media/profile_pictures/<str:filename>",
        public_profile_picture,
    ),

]


# Local development media

if settings.DEBUG and not settings.USE_NEON_STORAGE:

    urlpatterns += static(
        settings.MEDIA_URL,
        document_root=settings.MEDIA_ROOT,
    )