from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q

from friendships.services import are_friends, lock_users

from .events import (
    broadcast_personal_receipt, broadcast_personal_message,
    broadcast_group_message, logger,
)
from .media_validation import validate_attachment
from .models import PersonalMessage, ChatGroup, GroupMessage


MAX_MESSAGE_LENGTH = 2000


def validate_user(user):
    if not user.is_authenticated or not user.is_active:
        raise PermissionDenied(
            "An active authenticated account is required."
        )


def validate_message(content, *, allow_empty=False):
    if not isinstance(content, str):
        raise ValidationError("Invalid message content.")
    content = content.strip()
    if not content and not allow_empty:
        raise ValidationError("Message cannot be empty.")
    if len(content) > MAX_MESSAGE_LENGTH:
        raise ValidationError("Message cannot exceed 2000 characters.")
    return content


def prepare_attachment(content, attachment, attachment_kind):
    if (attachment is None) != (not attachment_kind):
        raise ValidationError("Provide an attachment and its kind together.")
    content = validate_message(content, allow_empty=attachment is not None)
    validated = (
        validate_attachment(attachment, attachment_kind)
        if attachment is not None else None
    )
    return content, validated


def store_attachment(message, validated):
    if validated is not None:
        message.attachment_kind = validated.kind
        message.attachment_mime = validated.mime
        message.attachment_size = validated.size
        message.attachment.save(
            validated.file.name, validated.file, save=False
        )


def clean_failed_attachment(message):
    # Storage is not transactional. Remove a file if its database insert fails.
    if message is not None and message.attachment and message.attachment._committed:
        try:
            message.attachment.storage.delete(message.attachment.name)
        except Exception:
            logger.exception("Unable to clean up failed chat attachment.")


def send_personal_message(sender, receiver, content, *, attachment=None, attachment_kind="", is_forwarded=False, album_id=None):
    validate_user(sender)
    if not receiver.is_active:
        raise ValidationError("This account is inactive.")
    if sender.pk == receiver.pk:
        raise ValidationError("You cannot send a message to yourself.")
    if not are_friends(sender, receiver):
        raise PermissionDenied("You can only message approved friends.")

    # Validate file bytes only after the preliminary authorization check and
    # before holding database locks during potentially slow FFprobe work.
    content, validated = prepare_attachment(content, attachment, attachment_kind)
    message = None
    try:
        with transaction.atomic():
            lock_users(sender.pk, receiver.pk)
            User = get_user_model()
            sender = User.objects.get(pk=sender.pk)
            receiver = User.objects.get(pk=receiver.pk)
            validate_user(sender)
            if not receiver.is_active:
                raise ValidationError("This account is inactive.")
            if not are_friends(sender, receiver):
                raise PermissionDenied("You can only message approved friends.")

            message = PersonalMessage(
                sender=sender, receiver=receiver, content=content, is_forwarded=is_forwarded, album_id=album_id
            )
            store_attachment(message, validated)
            message.save(force_insert=True)
            broadcast_personal_message(message)
    except Exception:
        clean_failed_attachment(message)
        raise
    finally:
        if validated is not None:
            validated.file.close()
    return message


def get_personal_messages(user, friend):
    validate_user(user)
    if not are_friends(user, friend):
        raise PermissionDenied(
            "You can only access approved friend conversations."
        )
    return PersonalMessage.objects.filter(
        Q(sender=user, receiver=friend) | Q(sender=friend, receiver=user)
    ).select_related("sender", "receiver").prefetch_related(
        "reactions", "hidden_for"
    ).order_by("created_at", "id")


@transaction.atomic
def mark_messages_as_read(user, friend, message_ids=None):
    validate_user(user)
    if not are_friends(user, friend):
        raise PermissionDenied("You cannot access this conversation.")
    messages = PersonalMessage.objects.filter(
        sender=friend, receiver=user, is_read=False,
        deleted_for_everyone_at__isnull=True,
    ).exclude(hidden_for=user)
    if message_ids is not None:
        messages = messages.filter(pk__in=message_ids)
    unread_ids = list(
        messages.select_for_update().order_by("pk").values_list("pk", flat=True)
    )
    if not unread_ids:
        return 0
    updated_count = PersonalMessage.objects.filter(
        pk__in=unread_ids
    ).update(is_read=True)
    for message_id in unread_ids:
        broadcast_personal_receipt(message_id, friend.pk, user.pk)
    return updated_count


def get_unread_message_count(user):
    validate_user(user)
    return PersonalMessage.objects.filter(
        receiver=user, is_read=False, deleted_for_everyone_at__isnull=True,
    ).exclude(hidden_for=user).count()


def validate_group_member(user, group):
    validate_user(user)
    if not group.members.filter(pk=user.pk).exists():
        raise PermissionDenied("Only group members can access this group.")


def validate_group_creator(user, group):
    validate_user(user)
    if group.created_by_id != user.pk:
        raise PermissionDenied("Only the group creator can manage members.")


@transaction.atomic
def create_group(creator, name, members):
    validate_user(creator)
    if not isinstance(name, str):
        raise ValidationError("Invalid group name.")
    name = name.strip()
    if not name or len(name) > 100:
        raise ValidationError("Group name must contain 1 to 100 characters.")
    members = {
        member.pk: member for member in members if member.pk != creator.pk
    }
    if not members:
        raise ValidationError("Select at least one approved friend.")
    for member in members.values():
        if not member.is_active:
            raise ValidationError("Inactive users cannot join groups.")
        if not are_friends(creator, member):
            raise PermissionDenied("Only approved friends can be added.")
    group = ChatGroup.objects.create(name=name, created_by=creator)
    group.members.add(creator)
    group.members.add(*members.values())
    return group


@transaction.atomic
def add_group_member(creator, group, member):
    group = ChatGroup.objects.select_for_update().get(pk=group.pk)
    validate_group_creator(creator, group)
    if not member.is_active:
        raise ValidationError("This account is inactive.")
    if group.members.filter(pk=member.pk).exists():
        raise ValidationError("This user is already a group member.")
    if not are_friends(creator, member):
        raise PermissionDenied("Only approved friends can be added.")
    group.members.add(member)
    return group


@transaction.atomic
def remove_group_member(creator, group, member):
    group = ChatGroup.objects.select_for_update().get(pk=group.pk)
    validate_group_creator(creator, group)
    if member.pk == creator.pk:
        raise ValidationError("The group creator cannot be removed.")
    if not group.members.filter(pk=member.pk).exists():
        raise ValidationError("This user is not a group member.")
    group.members.remove(member)
    return group


def send_group_message(sender, group, content, *, attachment=None, attachment_kind="", is_forwarded=False, album_id=None):
    validate_group_member(sender, group)
    content, validated = prepare_attachment(content, attachment, attachment_kind)
    message = None
    try:
        with transaction.atomic():
            group = ChatGroup.objects.select_for_update().get(pk=group.pk)
            sender = get_user_model().objects.get(pk=sender.pk)
            validate_group_member(sender, group)
            message = GroupMessage(group=group, sender=sender, content=content, is_forwarded=is_forwarded, album_id=album_id)
            store_attachment(message, validated)
            message.save(force_insert=True)
            broadcast_group_message(message)
    except Exception:
        clean_failed_attachment(message)
        raise
    finally:
        if validated is not None:
            validated.file.close()
    return message


def get_group_messages(user, group):
    validate_group_member(user, group)
    return GroupMessage.objects.filter(
        group=group, group__members=user
    ).select_related("sender").prefetch_related(
        "reactions", "hidden_for"
    ).order_by("created_at", "id")


def get_user_groups(user):
    validate_user(user)
    return ChatGroup.objects.filter(members=user).select_related(
        "created_by"
    ).prefetch_related("members").order_by("-created_at")
