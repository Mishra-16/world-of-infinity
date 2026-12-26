from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from rest_framework_simplejwt.token_blacklist.models import (
    OutstandingToken,
    BlacklistedToken,
)


User = get_user_model()


class ChangePasswordSerializer(serializers.Serializer):

    current_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        max_length=4096
    )

    new_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        min_length=8,
        max_length=128
    )

    confirm_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        max_length=128
    )

    def validate(self, attrs):
        password = attrs["new_password"]

        if password != attrs["confirm_password"]:
            raise serializers.ValidationError({
                "confirm_password": "Passwords do not match."
            })

        if not (
            any(c.isupper() for c in password)
            and any(c.islower() for c in password)
            and any(c.isdigit() for c in password)
            and any(
                not c.isalnum() and not c.isspace()
                for c in password
            )
        ):
            raise serializers.ValidationError({
                "new_password": (
                    "Include uppercase, lowercase, "
                    "number and special character."
                )
            })

        return attrs


class ChangePasswordView(APIView):

    permission_classes = [IsAuthenticated]
    throttle_scope = "login"

    @transaction.atomic
    def post(self, request):

        serializer = ChangePasswordSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        user = User.objects.select_for_update().get(
            pk=request.user.pk
        )

        current_password = serializer.validated_data[
            "current_password"
        ]

        new_password = serializer.validated_data[
            "new_password"
        ]

        if not user.check_password(current_password):
            return Response(
                {
                    "current_password":
                        "Current password is incorrect."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        if user.check_password(new_password):
            return Response(
                {
                    "new_password":
                        "Choose a different password."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            validate_password(new_password, user=user)

        except ValidationError as error:
            return Response(
                {"new_password": error.messages},
                status=status.HTTP_400_BAD_REQUEST
            )

        user.set_password(new_password)

        user.save(update_fields=["password"])

        tokens = OutstandingToken.objects.filter(
            user=user,
            expires_at__gt=timezone.now()
        )

        for token in tokens:
            BlacklistedToken.objects.get_or_create(
                token=token
            )

        return Response(
            {
                "message": (
                    "Password changed successfully. "
                    "Please sign in again."
                )
            },
            status=status.HTTP_200_OK
        )