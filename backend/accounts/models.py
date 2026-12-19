from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q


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

    is_owner = models.BooleanField(default=False)

    REQUIRED_FIELDS = ["email"]

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["is_owner"],
                condition=Q(is_owner=True),
                name="only_one_application_owner"
            )
        ]

    def save(self, *args, **kwargs):
        if self.email == "":
            self.email = None

        super().save(*args, **kwargs)

    def __str__(self):
        return self.username