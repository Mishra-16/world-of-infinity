from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from .models import FriendRequest, Friendship
from messaging.events import broadcast_friendship_update


User = get_user_model()


# Check whether two users are already friends
def are_friends(user_one, user_two):
    return Friendship.objects.filter(
        Q(user_one=user_one, user_two=user_two)
        | Q(user_one=user_two, user_two=user_one)
    ).exists()


# Lock both users to prevent concurrent duplicate operations
def lock_users(first_id, second_id):
    list(
        User.objects.select_for_update()
        .filter(pk__in=[first_id, second_id])
        .order_by("pk")
    )


# Send a friend request
@transaction.atomic
def send_friend_request(sender, receiver):

    if not sender.is_authenticated or not sender.is_active:
        raise PermissionDenied("Authentication required.")

    if not receiver.is_active:
        raise ValidationError("This account is inactive.")

    if sender.pk == receiver.pk:
        raise ValidationError(
            "You cannot send a friend request to yourself."
        )

    lock_users(sender.pk, receiver.pk)

    if are_friends(sender, receiver):
        raise ValidationError("You are already friends.")

    pending_request = FriendRequest.objects.filter(
        Q(sender=sender, receiver=receiver)
        | Q(sender=receiver, receiver=sender),
        status=FriendRequest.Status.PENDING
    ).exists()

    if pending_request:
        raise ValidationError(
            "A pending friend request already exists."
        )

    friend_request = FriendRequest.objects.create(
        sender=sender,
        receiver=receiver,
        status=FriendRequest.Status.PENDING
    )

    owner_ids = User.objects.filter(
        is_owner=True,
        is_active=True
    ).values_list("id", flat=True)

    broadcast_friendship_update(
        [sender.pk, *owner_ids]
    )

    return friend_request


# Approve or reject a friend request
@transaction.atomic
def review_friend_request(owner, request_id, decision):

    if not owner.is_authenticated or not User.objects.filter(
        pk=owner.pk,
        is_owner=True,
        is_active=True
    ).exists():
        raise PermissionDenied(
            "Only the application owner can review requests."
        )

    if decision not in [
        FriendRequest.Status.ACCEPTED,
        FriendRequest.Status.REJECTED
    ]:
        raise ValidationError("Invalid decision.")

    request = FriendRequest.objects.get(pk=request_id)

    lock_users(request.sender_id, request.receiver_id)

    request = FriendRequest.objects.select_for_update().get(
        pk=request_id
    )

    if request.status != FriendRequest.Status.PENDING:
        raise ValidationError(
            "This request has already been reviewed."
        )

    if decision == FriendRequest.Status.ACCEPTED:

        first_id, second_id = sorted([
            request.sender_id,
            request.receiver_id
        ])

        if not are_friends(request.sender, request.receiver):
            Friendship.objects.create(
                user_one_id=first_id,
                user_two_id=second_id
            )

    request.status = decision
    request.reviewed_by = owner
    request.reviewed_at = timezone.now()

    request.save(update_fields=[
        "status",
        "reviewed_by",
        "reviewed_at"
    ])

    owner_ids = User.objects.filter(
        is_owner=True,
        is_active=True
    ).values_list("id", flat=True)

    recipients = {request.sender_id, *owner_ids}

    if decision == FriendRequest.Status.ACCEPTED:
        recipients.add(request.receiver_id)

    broadcast_friendship_update(recipients)

    return request


# Retrieve a user's approved friends
def get_friends(user):

    return User.objects.filter(
        Q(friendships_as_first__user_two=user)
        | Q(friendships_as_second__user_one=user)
    ).distinct().order_by("username")


# Retrieve pending requests for the owner
def get_pending_requests(owner):

    if not owner.is_authenticated or not User.objects.filter(
        pk=owner.pk,
        is_owner=True,
        is_active=True
    ).exists():
        raise PermissionDenied(
            "Only the application owner can access this queue."
        )

    return FriendRequest.objects.filter(
        status=FriendRequest.Status.PENDING
    ).select_related("sender", "receiver")