from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower


class User(AbstractUser):

    email = models.EmailField(
        unique=True,
        null=True,
        blank=True
    )

    display_name = models.CharField(
        max_length=100,
        blank=True
    )

    about = models.CharField(
        max_length=160,
        blank=True,
        default=""
    )
    
    profile_picture = models.ImageField(
    upload_to="profile_pictures/",
    blank=True,
    default=""
)

    is_owner = models.BooleanField(default=False)
    show_online_status = models.BooleanField(default=True)

    REQUIRED_FIELDS = ["email"]

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["is_owner"],
                condition=Q(is_owner=True),
                name="only_one_application_owner"
            ),

            models.UniqueConstraint(
                Lower("username"),
                name="unique_username_case_insensitive"
            ),
        ]

    def save(self, *args, **kwargs):
        if self.email == "":
            self.email = None

        super().save(*args, **kwargs)

    def __str__(self):
        return self.username