from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import FriendRequest

User = get_user_model()


class PublicUserSerializer(serializers.ModelSerializer):

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "display_name",
            "profile_picture",
        ]
        read_only_fields = fields


class FriendRequestSerializer(serializers.ModelSerializer):

    sender = PublicUserSerializer(read_only=True)
    receiver = PublicUserSerializer(read_only=True)

    class Meta:
        model = FriendRequest
        fields = [
            "id",
            "sender",
            "receiver",
            "status",
            "created_at",
            "reviewed_at",
        ]
        read_only_fields = fields


class SendFriendRequestSerializer(serializers.Serializer):

    receiver_id = serializers.IntegerField(min_value=1)


class ReviewFriendRequestSerializer(serializers.Serializer):

    decision = serializers.ChoiceField(
        choices=["accepted", "rejected"]
    )