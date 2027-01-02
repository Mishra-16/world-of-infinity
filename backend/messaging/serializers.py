from rest_framework import serializers

from friendships.serializers import PublicUserSerializer

from .models import AttachmentKind, PersonalMessage, ChatGroup, GroupMessage


class MessageStateSerializer(serializers.ModelSerializer):
    hidden_for_me = serializers.SerializerMethodField()
    reactions = serializers.SerializerMethodField()
    attachment = serializers.SerializerMethodField()

    def get_hidden_for_me(self, obj):
        viewer = self.context.get("viewer")
        return bool(
            viewer and any(user.pk == viewer.pk for user in obj.hidden_for.all())
        )

    def get_reactions(self, obj):
        return [
            {"user_id": reaction.user_id, "emoji": reaction.emoji}
            for reaction in obj.reactions.all()
        ]

    def get_attachment(self, obj):
        viewer = self.context.get("viewer")
        if (
            not viewer or not viewer.is_authenticated or not viewer.is_active
            or obj.deleted_for_everyone_at or not obj.attachment
        ):
            return None
        # Access is checked again when the attachment is downloaded.
        # Never expose the private storage filename or a public media URL.
        return {
            "kind": obj.attachment_kind,
            "mime": obj.attachment_mime,
            "size": obj.attachment_size,
        }

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if data["hidden_for_me"]:
            data["content"] = ""
            data["reactions"] = []
            data["attachment"] = None
        elif instance.deleted_for_everyone_at:
            data["content"] = "This message was deleted."
            data["reactions"] = []
            data["attachment"] = None
        return data


class PersonalMessageSerializer(MessageStateSerializer):
    sender = PublicUserSerializer(read_only=True)
    receiver = PublicUserSerializer(read_only=True)
    is_delivered = serializers.SerializerMethodField()

    def get_is_delivered(self, obj):
        return obj.is_read or obj.delivered_at is not None

    class Meta:
        model = PersonalMessage
        fields = [
            "id", "sender", "receiver", "content", "is_delivered",
            "is_read", "created_at", "edited_at", "deleted_for_everyone_at",
            "hidden_for_me", "reactions", "action_version", "attachment", "is_forwarded", "album_id",
        ]
        read_only_fields = fields


class SendMessageSerializer(serializers.Serializer):
    is_forwarded = serializers.BooleanField(default=False)
    album_id = serializers.UUIDField(required=False, allow_null=True)
    content = serializers.CharField(
        max_length=2000, allow_blank=True, trim_whitespace=True,
        required=False, default="",
    )
    attachment = serializers.FileField(required=False, allow_empty_file=False)
    attachment_kind = serializers.ChoiceField(
        choices=AttachmentKind.choices, required=False, allow_blank=True,
        default="",
    )

    def validate(self, data):
        attachment = data.get("attachment")
        if data.get("album_id") and (not attachment or data.get("attachment_kind") != "image"):
            raise serializers.ValidationError("Albums require a photo.")
        kind = data.get("attachment_kind", "")
        if bool(attachment is not None) != bool(kind):
            raise serializers.ValidationError(
                "Provide an attachment and its kind together."
            )
        if attachment is None and not data.get("content"):
            raise serializers.ValidationError("Message cannot be empty.")
        return data


class ChatGroupSerializer(serializers.ModelSerializer):
    created_by = PublicUserSerializer(read_only=True)
    members = PublicUserSerializer(many=True, read_only=True)

    class Meta:
        model = ChatGroup
        fields = ["id", "name", "created_by", "members", "created_at"]
        read_only_fields = fields


class GroupMessageSerializer(MessageStateSerializer):
    sender = PublicUserSerializer(read_only=True)

    class Meta:
        model = GroupMessage
        fields = [
            "id", "group", "sender", "content", "created_at", "edited_at",
            "deleted_for_everyone_at", "hidden_for_me", "reactions",
            "action_version", "attachment", "is_forwarded", "album_id",
        ]
        read_only_fields = fields


class CreateGroupSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100, allow_blank=False)
    member_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1), allow_empty=False
    )


class AddGroupMemberSerializer(serializers.Serializer):
    member_id = serializers.IntegerField(min_value=1)


class MarkMessagesReadSerializer(serializers.Serializer):
    message_ids = serializers.ListField(
        child=serializers.IntegerField(
            min_value=1, max_value=9223372036854775807,
        ),
        required=False, max_length=200,
    )
