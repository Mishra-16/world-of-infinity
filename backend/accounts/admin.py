from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class CustomUserAdmin(UserAdmin):

    list_display = (
        "username",
        "email",
        "display_name",
        "is_owner",
        "is_staff",
        "is_active",
        "date_joined",
    )

    list_filter = (
        "is_owner",
        "is_staff",
        "is_active",
    )

    search_fields = (
        "username",
        "email",
        "display_name",
    )

    ordering = ("-date_joined",)

    readonly_fields = ("is_owner",)

    fieldsets = UserAdmin.fieldsets + (
        (
            "Infinity Profile",
            {
                "fields": (
                    "display_name",
                    "is_owner",
                )
            },
        ),
    )

    add_fieldsets = UserAdmin.add_fieldsets + (
        (
            "Infinity Profile",
            {
                "fields": (
                    "email",
                    "display_name",
                )
            },
        ),
    )


# Admin panel branding
admin.site.site_header = "World of Infinity Administration"
admin.site.site_title = "Infinity Admin"
admin.site.index_title = "Administration Dashboard"