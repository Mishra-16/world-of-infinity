from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Length, Trim
from django.db.models.lookups import GreaterThan, LessThanOrEqual


class PersonalMessage(models.Model):

    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sent_messages"
    )

    receiver = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="received_messages"
    )

    content = models.CharField(max_length=2000)

    is_read = models.BooleanField(default=False)

    delivered_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]

        indexes = [
            models.Index(
                fields=["sender", "receiver", "created_at"]
            )
        ]

        constraints = [
            models.CheckConstraint(
                condition=~Q(sender=F("receiver")),
                name="prevent_self_messaging"
            ),

            models.CheckConstraint(
                condition=GreaterThan(
                    Length(Trim("content")), 0
                ),
                name="personal_message_not_empty"
            ),

            models.CheckConstraint(
                condition=LessThanOrEqual(
                    Length("content"), 2000
                ),
                name="personal_message_length_limit"
            )
        ]

    def __str__(self):
        return (
            f"{self.sender.username} -> "
            f"{self.receiver.username}"
        )


class ChatGroup(models.Model):

    name = models.CharField(max_length=100)

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="created_chat_groups"
    )

    members = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        related_name="chat_groups"
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

        constraints = [
            models.CheckConstraint(
                condition=GreaterThan(
                    Length(Trim("name")), 0
                ),
                name="chat_group_name_not_empty"
            )
        ]

    def __str__(self):
        return self.name


class GroupMessage(models.Model):

    group = models.ForeignKey(
        ChatGroup,
        on_delete=models.CASCADE,
        related_name="messages"
    )

    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sent_group_messages"
    )

    content = models.CharField(max_length=2000)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]

        indexes = [
            models.Index(
                fields=["group", "created_at"]
            )
        ]

        constraints = [
            models.CheckConstraint(
                condition=GreaterThan(
                    Length(Trim("content")), 0
                ),
                name="group_message_not_empty"
            ),

            models.CheckConstraint(
                condition=LessThanOrEqual(
                    Length("content"), 2000
                ),
                name="group_message_length_limit"
            )
        ]

    def __str__(self):
        return (
            f"{self.sender.username} "
            f"in {self.group.name}"
        )