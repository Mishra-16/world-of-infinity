from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Length, Trim
from django.db.models.lookups import GreaterThan, LessThanOrEqual

from .storage import chat_attachment_path, private_chat_storage


class AttachmentKind(models.TextChoices):
    IMAGE = "image", "Image"
    AUDIO = "audio", "Audio"
    VIDEO = "video", "Video"


def message_has_content_or_attachment():
    return (
        Q(GreaterThan(Length(Trim("content")), 0))
        | ~Q(attachment="")
    )


def consistent_attachment_fields():
    return (
        Q(
            attachment="",
            attachment_kind="",
            attachment_mime="",
            attachment_size=0,
        )
        | (
            ~Q(attachment="")
            & Q(attachment_kind__in=AttachmentKind.values)
            & ~Q(attachment_mime="")
            & Q(attachment_size__gt=0)
        )
    )


class MessageActionFields(models.Model):

    edited_at = models.DateTimeField(
        null=True,
        blank=True
    )

    deleted_for_everyone_at = models.DateTimeField(
        null=True,
        blank=True
    )

    hidden_for = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        blank=True,
        related_name="+"
    )

    action_version = models.PositiveBigIntegerField(
        default=0
    )

    is_forwarded = models.BooleanField(default=False)
    album_id = models.UUIDField(null=True, blank=True)

    # Media fields are shared by personal and group messages.
    # Existing text messages retain empty attachment fields.
    attachment = models.FileField(
        storage=private_chat_storage,
        upload_to=chat_attachment_path,
        max_length=255,
        blank=True,
        default="",
    )

    attachment_kind = models.CharField(
        max_length=10,
        choices=AttachmentKind.choices,
        blank=True,
        default="",
    )

    attachment_mime = models.CharField(
        max_length=100,
        blank=True,
        default="",
    )

    attachment_size = models.PositiveBigIntegerField(
        default=0,
    )

    class Meta:
        abstract = True


class PersonalMessage(MessageActionFields):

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

    content = models.CharField(
        max_length=2000,
        blank=True,
        default="",
    )

    is_read = models.BooleanField(default=False)

    delivered_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    pinned_at = models.DateTimeField(
        null=True,
        blank=True
    )

    pinned_until = models.DateTimeField(
        null=True,
        blank=True
    )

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
                condition=message_has_content_or_attachment(),
                name="personal_message_not_empty"
            ),

            models.CheckConstraint(
                condition=LessThanOrEqual(
                    Length("content"), 2000
                ),
                name="personal_message_length_limit"
            ),

            models.CheckConstraint(
                condition=consistent_attachment_fields(),
                name="personal_message_attachment_valid"
            ),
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


class GroupMessage(MessageActionFields):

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

    content = models.CharField(
        max_length=2000,
        blank=True,
        default="",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    pinned_at = models.DateTimeField(
        null=True,
        blank=True
    )

    pinned_until = models.DateTimeField(
        null=True,
        blank=True
    )

    class Meta:
        ordering = ["created_at", "id"]

        indexes = [
            models.Index(
                fields=["group", "created_at"]
            )
        ]

        constraints = [
            models.CheckConstraint(
                condition=message_has_content_or_attachment(),
                name="group_message_not_empty"
            ),

            models.CheckConstraint(
                condition=LessThanOrEqual(
                    Length("content"), 2000
                ),
                name="group_message_length_limit"
            ),

            models.CheckConstraint(
                condition=consistent_attachment_fields(),
                name="group_message_attachment_valid"
            ),
        ]

    def __str__(self):
        return (
            f"{self.sender.username} "
            f"in {self.group.name}"
        )


class PersonalMessageReaction(models.Model):

    message = models.ForeignKey(
        PersonalMessage,
        on_delete=models.CASCADE,
        related_name="reactions"
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="+"
    )

    emoji = models.CharField(max_length=32)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["message", "user"],
                name="unique_personal_message_reaction"
            )
        ]


class GroupMessageReaction(models.Model):

    message = models.ForeignKey(
        GroupMessage,
        on_delete=models.CASCADE,
        related_name="reactions"
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="+"
    )

    emoji = models.CharField(max_length=32)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["message", "user"],
                name="unique_group_message_reaction"
            )
        ]
