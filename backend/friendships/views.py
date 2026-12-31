from django.contrib.auth import get_user_model
from django.core.exceptions import (
    PermissionDenied,
    ValidationError,
)
from django.db.models import Case, Q, When
from django.shortcuts import get_object_or_404

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import FriendRequest

from .serializers import (
    PublicUserSerializer,
    FriendRequestSerializer,
    SendFriendRequestSerializer,
    ReviewFriendRequestSerializer,
)

from .services import (
    send_friend_request,
    review_friend_request,
    get_friends,
    get_pending_requests,
)

User = get_user_model()


class UserSearchView(APIView):

    def get(self, request):

        query = request.query_params.get("q", "").strip().lstrip("@").strip()

        if not query:
            return Response([])

        users = User.objects.filter(
            Q(username__icontains=query)
            | Q(display_name__icontains=query)
            | Q(email__iexact=query),
            is_active=True
        ).exclude(
            pk=request.user.pk
        ).order_by(
            Case(
                When(email__iexact=query, then=-1),
                When(username__iexact=query, then=0),
                When(display_name__iexact=query, then=0),
                When(username__istartswith=query, then=1),
                When(username__icontains=query, then=2),
                default=3,
            ),
            "username",
        )[:30]

        return Response(
            PublicUserSerializer(users, many=True).data
        )


class SendFriendRequestView(APIView):

    def post(self, request):

        serializer = SendFriendRequestSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        receiver = get_object_or_404(
            User,
            pk=serializer.validated_data["receiver_id"],
            is_active=True
        )

        try:
            friend_request = send_friend_request(
                request.user, receiver
            )

        except ValidationError as error:
            return Response(
                {"detail": error.messages},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            FriendRequestSerializer(friend_request).data,
            status=status.HTTP_201_CREATED
        )


class FriendRequestListView(APIView):

    def get(self, request):

        requests = FriendRequest.objects.filter(
            sender=request.user,
            status=FriendRequest.Status.PENDING
        ).select_related("sender", "receiver")
        return Response(
            FriendRequestSerializer(
                requests, many=True
            ).data
        )


class FriendsListView(APIView):

    def get(self, request):

        friends = get_friends(request.user)

        return Response(
            PublicUserSerializer(friends, many=True).data
        )


class PendingApprovalsView(APIView):

    def get(self, request):

        requests = get_pending_requests(request.user)

        return Response(
            FriendRequestSerializer(
                requests, many=True
            ).data
        )


class ReviewFriendRequestView(APIView):

    def post(self, request, request_id):

        if not request.user.is_owner:
            raise PermissionDenied(
                "Only the application owner can review requests."
            )

        serializer = ReviewFriendRequestSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        try:
            friend_request = review_friend_request(
                request.user,
                request_id,
                serializer.validated_data["decision"]
            )

        except FriendRequest.DoesNotExist:
            return Response(
                {"detail": "Friend request not found."},
                status=status.HTTP_404_NOT_FOUND
            )

        except ValidationError as error:
            return Response(
                {"detail": error.messages},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            FriendRequestSerializer(friend_request).data
        )