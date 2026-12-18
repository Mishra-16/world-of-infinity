from rest_framework import serializers

from friendships.serializers import PublicUserSerializer
from .models import PersonalMessage, ChatGroup, GroupMessage


class PersonalMessageSerializer(serializers.ModelSerializer):

    sender = PublicUserSerializer(read_only=True)
    receiver = PublicUserSerializer(read_only=True)

    class Meta:
        model = PersonalMessage
        fields = [
            "id",
            "sender",
            "receiver",
            "content",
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