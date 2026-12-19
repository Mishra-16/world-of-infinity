from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from .serializers import MarkMessagesReadSerializer

from .serializers import (
    PersonalMessageSerializer,
    SendMessageSerializer,
)

from .services import (
    send_personal_message,
    get_personal_messages,
    mark_messages_as_read,
    get_unread_message_count,
)

User = get_user_model()


class PersonalConversationView(APIView):

    def get(self, request, friend_id):

        friend = get_object_or_404(
            User,
            pk=friend_id
        )

        messages = get_personal_messages(
            request.user, friend
        )

        return Response(
            PersonalMessageSerializer(
                messages, many=True
            ).data
        )

    def post(self, request, friend_id):

        friend = get_object_or_404(
            User,
            pk=friend_id,
            is_active=True
        )

        serializer = SendMessageSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        try:
            message = send_personal_message(
                request.user,
                friend,
                serializer.validated_data["content"]
            )

        except ValidationError as error:
            return Response(
                {"detail": error.messages},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            PersonalMessageSerializer(message).data,
            status=status.HTTP_201_CREATED
        )


class MarkMessagesReadView(APIView):

    def post(self, request, friend_id):

        friend = get_object_or_404(
            User,
            pk=friend_id
        )

        serializer = MarkMessagesReadSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        updated_count = mark_messages_as_read(
            request.user,
            friend,
            serializer.validated_data.get("message_ids"),
        )

        return Response({
            "message": "Messages marked as read.",
            "updated_count": updated_count
        })


class UnreadMessageCountView(APIView):

    def get(self, request):

        count = get_unread_message_count(
            request.user
        )

        return Response({
            "unread_count": count
        })

from .models import ChatGroup

from .serializers import (
    ChatGroupSerializer,
    GroupMessageSerializer,
    CreateGroupSerializer,
    AddGroupMemberSerializer,
)

from .services import (
    create_group,
    add_group_member,
    remove_group_member,
    send_group_message,
    get_group_messages,
    get_user_groups,
)


class GroupListCreateView(APIView):

    def get(self, request):

        groups = get_user_groups(request.user)

        return Response(
            ChatGroupSerializer(groups, many=True).data
        )

    def post(self, request):

        serializer = CreateGroupSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        member_ids = set(
            serializer.validated_data["member_ids"]
        )

        members = list(
            User.objects.filter(
                pk__in=member_ids,
                is_active=True
            )
        )

        if len(members) != len(member_ids):
            return Response(
                {"detail": "Invalid or inactive group members."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            group = create_group(
                request.user,
                serializer.validated_data["name"],
                members
            )

        except ValidationError as error:
            return Response(
                {"detail": error.messages},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            ChatGroupSerializer(group).data,
            status=status.HTTP_201_CREATED
        )


class GroupConversationView(APIView):

    def get(self, request, group_id):

        group = get_object_or_404(
            ChatGroup, pk=group_id
        )

        messages = get_group_messages(
            request.user, group
        )

        return Response(
            GroupMessageSerializer(
                messages, many=True
            ).data
        )

    def post(self, request, group_id):

        group = get_object_or_404(
            ChatGroup, pk=group_id
        )

        serializer = SendMessageSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        try:
            message = send_group_message(
                request.user,
                group,
                serializer.validated_data["content"]
            )

        except ValidationError as error:
            return Response(
                {"detail": error.messages},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            GroupMessageSerializer(message).data,
            status=status.HTTP_201_CREATED
        )


class AddGroupMemberView(APIView):

    def post(self, request, group_id):

        group = get_object_or_404(
            ChatGroup,
            pk=group_id,
            created_by=request.user
        )

        serializer = AddGroupMemberSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        member = get_object_or_404(
            User,
            pk=serializer.validated_data["member_id"],
            is_active=True
        )

        try:
            group = add_group_member(
                request.user, group, member
            )

        except ValidationError as error:
            return Response(
                {"detail": error.messages},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            ChatGroupSerializer(group).data
        )


class RemoveGroupMemberView(APIView):

    def delete(self, request, group_id, member_id):

        group = get_object_or_404(
            ChatGroup,
            pk=group_id,
            created_by=request.user
        )

        member = get_object_or_404(
            User, pk=member_id
        )

        try:
            remove_group_member(
                request.user, group, member
            )

        except ValidationError as error:
            return Response(
                {"detail": error.messages},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )