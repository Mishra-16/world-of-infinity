from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Least, Greatest


class FriendRequest(models.Model):

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        REJECTED = "rejected", "Rejected"

    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sent_friend_requests"
    )

    receiver = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="received_friend_requests"
    )

    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.PENDING
    )

    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_friend_requests"
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    reviewed_at = models.DateTimeField(
        null=True,
        blank=True
    )

    class Meta:
        ordering = ["-created_at"]

        constraints = [
            models.CheckConstraint(
                condition=~Q(sender=F("receiver")),
                name="prevent_self_friend_request"
            ),

            models.UniqueConstraint(
                Least("sender_id", "receiver_id"),
                Greatest("sender_id", "receiver_id"),
                condition=Q(status="pending"),
                name="unique_pending_friend_request"
            ),

            models.CheckConstraint(
                condition=Q(
                    status__in=[
                        "pending",
                        "accepted",
                        "rejected"
                    ]
                ),
                name="valid_friend_request_status"
            )
        ]

    def __str__(self):
        return (
            f"{self.sender.username} -> "
            f"{self.receiver.username} "
            f"({self.status})"
        )


class Friendship(models.Model):

    user_one = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friendships_as_first"
    )

    user_two = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friendships_as_second"
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    class Meta:
        ordering = ["-created_at"]

        constraints = [
            models.CheckConstraint(
                condition=~Q(user_one=F("user_two")),
                name="prevent_self_friendship"
            ),

            models.UniqueConstraint(
                Least("user_one_id", "user_two_id"),
                Greatest("user_one_id", "user_two_id"),
                name="unique_mutual_friendship"
            )
        ]

    def __str__(self):
        return (
            f"{self.user_one.username} & "
            f"{self.user_two.username}"
        )