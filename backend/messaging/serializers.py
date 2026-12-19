from rest_framework import serializers

from friendships.serializers import PublicUserSerializer
from .models import PersonalMessage, ChatGroup, GroupMessage


class PersonalMessageSerializer(serializers.ModelSerializer):

    sender = PublicUserSerializer(read_only=True)
    receiver = PublicUserSerializer(read_only=True)
    is_delivered = serializers.SerializerMethodField()

    def get_is_delivered(self, obj):
        return obj.is_read or obj.delivered_at is not None

    class Meta:
        model = PersonalMessage
        fields = [
            "id",
            "sender",
            "receiver",
            "content",
            "is_delivered",
            "is_read",
            "created_at",
        ]
        read_only_fields = fields


class SendMessageSerializer(serializers.Serializer):

    content = serializers.CharField(
        max_length=2000,
        allow_blank=False,
        trim_whitespace=True
    )

class ChatGroupSerializer(serializers.ModelSerializer):

    created_by = PublicUserSerializer(read_only=True)
    members = PublicUserSerializer(
        many=True, read_only=True
    )

    class Meta:
        model = ChatGroup
        fields = [
            "id",
            "name",
            "created_by",
            "members",
            "created_at",
        ]
        read_only_fields = fields


class GroupMessageSerializer(serializers.ModelSerializer):

    sender = PublicUserSerializer(read_only=True)

    class Meta:
        model = GroupMessage
        fields = [
            "id",
            "group",
            "sender",
            "content",
            "created_at",
        ]
        read_only_fields = fields


class CreateGroupSerializer(serializers.Serializer):

    name = serializers.CharField(
        max_length=100,
        allow_blank=False
    )

    member_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False
    )


class AddGroupMemberSerializer(serializers.Serializer):

    member_id = serializers.IntegerField(min_value=1)

class MarkMessagesReadSerializer(serializers.Serializer):

    message_ids = serializers.ListField(
        child=serializers.IntegerField(
            min_value=1,
            max_value=9223372036854775807,
        ),
        required=False,
        max_length=200,
    )