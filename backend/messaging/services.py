from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from .events import broadcast_personal_receipt

from friendships.services import are_friends, lock_users
from .models import PersonalMessage, ChatGroup, GroupMessage
from .events import (
    broadcast_personal_message,
    broadcast_group_message,
)



MAX_MESSAGE_LENGTH = 2000


# Validate the authenticated user
def validate_user(user):

    if not user.is_authenticated or not user.is_active:
        raise PermissionDenied(
            "An active authenticated account is required."
        )


# Validate message content
def validate_message(content):

    if not isinstance(content, str):
        raise ValidationError("Invalid message content.")

    content = content.strip()

    if not content:
        raise ValidationError("Message cannot be empty.")

    if len(content) > MAX_MESSAGE_LENGTH:
        raise ValidationError(
            "Message cannot exceed 2000 characters."
        )

    return content


# Send a personal message
@transaction.atomic
def send_personal_message(sender, receiver, content):

    validate_user(sender)

    if not receiver.is_active:
        raise ValidationError("This account is inactive.")

    if sender.pk == receiver.pk:
        raise ValidationError(
            "You cannot send a message to yourself."
        )

    content = validate_message(content)

    lock_users(sender.pk, receiver.pk)

    if not are_friends(sender, receiver):
        raise PermissionDenied(
            "You can only message approved friends."
        )

    message = PersonalMessage.objects.create(
        sender=sender,
        receiver=receiver,
        content=content
    )

    broadcast_personal_message(message)

    return message


# Retrieve conversation history
def get_personal_messages(user, friend):

    validate_user(user)

    if not are_friends(user, friend):
        raise PermissionDenied(
            "You can only access approved friend conversations."
        )

    return PersonalMessage.objects.filter(
        Q(sender=user, receiver=friend)
        | Q(sender=friend, receiver=user)
    ).select_related(
        "sender", "receiver"
    ).order_by("created_at", "id")


# Mark received messages as read
@transaction.atomic
def mark_messages_as_read(user, friend, message_ids=None):

    validate_user(user)

    if not are_friends(user, friend):
        raise PermissionDenied(
            "You cannot access this conversation."
        )

    messages = PersonalMessage.objects.filter(
        sender=friend,
        receiver=user,
        is_read=False,
    )

    if message_ids is not None:
        messages = messages.filter(pk__in=message_ids)

    unread_ids = list(
        messages.select_for_update()
        .order_by("pk")
        .values_list("pk", flat=True)
    )

    if not unread_ids:
        return 0

    updated_count = PersonalMessage.objects.filter(
        pk__in=unread_ids
    ).update(is_read=True)

    for message_id in unread_ids:
        broadcast_personal_receipt(
            message_id,
            friend.pk,
            user.pk,
        )

    return updated_count


# Count unread messages
def get_unread_message_count(user):

    validate_user(user)

    return PersonalMessage.objects.filter(
        receiver=user,
        is_read=False
    ).count()

# Validate group membership
def validate_group_member(user, group):

    validate_user(user)

    if not group.members.filter(pk=user.pk).exists():
        raise PermissionDenied(
            "Only group members can access this group."
        )


# Validate group creator permissions
def validate_group_creator(user, group):

    validate_user(user)

    if group.created_by_id != user.pk:
        raise PermissionDenied(
            "Only the group creator can manage members."
        )


# Create a new group
@transaction.atomic
def create_group(creator, name, members):

    validate_user(creator)

    if not isinstance(name, str):
        raise ValidationError("Invalid group name.")

    name = name.strip()

    if not name or len(name) > 100:
        raise ValidationError(
            "Group name must contain 1 to 100 characters."
        )

    members = {
        member.pk: member
        for member in members
        if member.pk != creator.pk
    }

    if not members:
        raise ValidationError(
            "Select at least one approved friend."
        )

    for member in members.values():

        if not member.is_active:
            raise ValidationError(
                "Inactive users cannot join groups."
            )

        if not are_friends(creator, member):
            raise PermissionDenied(
                "Only approved friends can be added."
            )

    group = ChatGroup.objects.create(
        name=name,
        created_by=creator
    )

    group.members.add(creator)
    group.members.add(*members.values())

    return group


# Add a group member
@transaction.atomic
def add_group_member(creator, group, member):

    group = ChatGroup.objects.select_for_update().get(
        pk=group.pk
    )

    validate_group_creator(creator, group)

    if not member.is_active:
        raise ValidationError("This account is inactive.")

    if group.members.filter(pk=member.pk).exists():
        raise ValidationError(
            "This user is already a group member."
        )

    if not are_friends(creator, member):
        raise PermissionDenied(
            "Only approved friends can be added."
        )

    group.members.add(member)

    return group


# Remove a group member
@transaction.atomic
def remove_group_member(creator, group, member):

    group = ChatGroup.objects.select_for_update().get(
        pk=group.pk
    )

    validate_group_creator(creator, group)

    if member.pk == creator.pk:
        raise ValidationError(
            "The group creator cannot be removed."
        )

    if not group.members.filter(pk=member.pk).exists():
        raise ValidationError(
            "This user is not a group member."
        )

    group.members.remove(member)

    return group


# Send a group message
@transaction.atomic
def send_group_message(sender, group, content):

    group = ChatGroup.objects.select_for_update().get(
        pk=group.pk
    )

    validate_group_member(sender, group)

    content = validate_message(content)

    message = GroupMessage.objects.create(
        group=group,
        sender=sender,
        content=content
    )

    broadcast_group_message(message)

    return message


# Retrieve group conversation history
def get_group_messages(user, group):

    validate_group_member(user, group)

    return GroupMessage.objects.filter(
        group=group,
        group__members=user
    ).select_related(
        "sender"
    ).order_by("created_at", "id")


# Retrieve groups belonging to a user
def get_user_groups(user):

    validate_user(user)

    return ChatGroup.objects.filter(
        members=user
    ).select_related(
        "created_by"
    ).prefetch_related(
        "members"
    ).order_by("-created_at")