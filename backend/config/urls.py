from pathlib import Path

from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from django.http import FileResponse, Http404
from django.views.decorators.http import require_safe


# Supported public profile image formats

IMAGE_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".avif": "image/avif",
}


# Serve only public profile pictures in production

@require_safe
def public_profile_picture(request, filename):

    try:
        public_root = Path(settings.MEDIA_ROOT).resolve()

        profile_root = (
            public_root / "profile_pictures"
        ).resolve()

        private_root = Path(
            settings.CHAT_MEDIA_ROOT
        ).resolve()

        image_path = (
            profile_root / filename
        ).resolve()

        content_type = IMAGE_TYPES.get(
            image_path.suffix.lower()
        )

        if (
            not profile_root.is_relative_to(public_root)
            or profile_root == public_root
            or not image_path.is_relative_to(profile_root)
            or image_path.is_relative_to(private_root)
            or not image_path.is_file()
            or not content_type
        ):
            raise Http404("Image not found.")

        response = FileResponse(
            image_path.open("rb"),
            content_type=content_type,
        )

        response["X-Content-Type-Options"] = "nosniff"

        return response

    except (OSError, RuntimeError, ValueError):
        raise Http404("Image not found.")


urlpatterns = [

    path("admin/", admin.site.urls),

    path("api/auth/", include("accounts.urls")),

    path(
        "api/friendships/",
        include("friendships.urls")
    ),

    path(
        "api/messaging/",
        include("messaging.urls")
    ),

]


# Local development media

if settings.DEBUG:
    urlpatterns += static(
        settings.MEDIA_URL,
        document_root=settings.MEDIA_ROOT
    )

else:
    urlpatterns += [
        path(
            "media/profile_pictures/<path:filename>",
            public_profile_picture,
        ),
    ]