import logging

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction

from rest_framework import generics, status
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError

from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

from .serializers import (
    RegisterSerializer,
    LoginSerializer,
    UserSerializer,
    ProfileUpdateSerializer,
    ProfilePictureSerializer,
)


User = get_user_model()
logger = logging.getLogger(__name__)


class RegisterView(generics.CreateAPIView):

    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_scope = "register"

    def create(self, request, *args, **kwargs):

        serializer = self.get_serializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        try:

            with transaction.atomic():
                user = serializer.save()

        except IntegrityError:

            return Response(
                {"detail": "Username or email already exists."},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {
                "message": "Account created successfully.",

                "user": UserSerializer(
                    user,
                    context={"request": request}
                ).data
            },
            status=status.HTTP_201_CREATED
        )


class LoginView(TokenObtainPairView):

    serializer_class = LoginSerializer
    permission_classes = [AllowAny]
    throttle_scope = "login"


class CurrentUserView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        return Response(
            UserSerializer(
                request.user,
                context={"request": request}
            ).data
        )

    def patch(self, request):

        # A single-column update needs no extra SELECT FOR UPDATE round trip.
        if set(request.data) == {"about"}:
            serializer = ProfileUpdateSerializer(
                request.user, data=request.data, partial=True
            )
            serializer.is_valid(raise_exception=True)
            user = serializer.save()
            return Response(UserSerializer(user, context={"request": request}).data)

        try:

            with transaction.atomic():

                user = User.objects.select_for_update().get(
                    pk=request.user.pk
                )

                serializer = ProfileUpdateSerializer(
                    user,
                    data=request.data,
                    partial=True
                )

                serializer.is_valid(
                    raise_exception=True
                )

                user = serializer.save()

        except IntegrityError:

            return Response(
                {
                    "username": [
                        "Username already exists."
                    ]
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            UserSerializer(
                user,
                context={"request": request}
            ).data,

            status=status.HTTP_200_OK
        )


class ProfilePictureView(APIView):

    permission_classes = [IsAuthenticated]

    parser_classes = [
        MultiPartParser,
        FormParser,
    ]

    def post(self, request):

        serializer = ProfilePictureSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        picture = serializer.validated_data[
            "profile_picture"
        ]

        storage = User._meta.get_field(
            "profile_picture"
        ).storage

        new_name = None

        try:

            with transaction.atomic():

                user = User.objects.select_for_update().get(
                    pk=request.user.pk
                )

                old_name = user.profile_picture.name

                user.profile_picture.save(
                    picture.name,
                    picture,
                    save=False
                )

                new_name = user.profile_picture.name

                user.save(
                    update_fields=["profile_picture"]
                )

                if old_name and old_name != new_name:

                    transaction.on_commit(
                        lambda: storage.delete(old_name),
                        robust=True
                    )

        except Exception:

            if new_name:

                try:

                    storage.delete(new_name)

                except Exception:

                    logger.exception(
                        "Unable to clean up profile picture."
                    )

            raise

        return Response(
            UserSerializer(
                user,
                context={"request": request}
            ).data,

            status=status.HTTP_200_OK
        )

    def delete(self, request):

        with transaction.atomic():

            user = User.objects.select_for_update().get(
                pk=request.user.pk
            )

            old_name = user.profile_picture.name
            storage = user.profile_picture.storage

            if old_name:

                user.profile_picture = ""

                user.save(
                    update_fields=["profile_picture"]
                )

                transaction.on_commit(
                    lambda: storage.delete(old_name),
                    robust=True
                )

        return Response(
            UserSerializer(
                user,
                context={"request": request}
            ).data,

            status=status.HTTP_200_OK
        )


class LogoutView(APIView):

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_scope = "logout"

    def post(self, request):

        refresh_token = request.data.get("refresh")

        if (
            not isinstance(refresh_token, str)
            or not refresh_token.strip()
        ):

            return Response(
                {"detail": "Refresh token is required."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:

            token = RefreshToken(refresh_token)
            token.blacklist()

        except TokenError:

            return Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {"message": "Logged out successfully."},
            status=status.HTTP_200_OK
        )


class ScopedTokenRefreshView(TokenRefreshView):

    throttle_scope = "token_refresh"