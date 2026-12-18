from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError

from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "display_name",
            "is_owner",
        ]
        read_only_fields = fields


class RegisterSerializer(serializers.ModelSerializer):

    password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        min_length=8,
        max_length=128
    )

    confirm_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False
    )

    class Meta:
        model = User
        fields = [
            "username",
            "email",
            "display_name",
            "password",
            "confirm_password",
        ]

    def validate_username(self, value):

        if len(value) < 3:
            raise serializers.ValidationError(
                "Username must contain at least 3 characters."
            )

        if not all(
            char.isascii() and (char.isalnum() or char == "_")
            for char in value
        ):
            raise serializers.ValidationError(
                "Use only letters, numbers and underscores."
            )

        if User.objects.filter(
            username__iexact=value
        ).exists():
            raise serializers.ValidationError(
                "Username already exists."
            )

        return value

    def validate_email(self, value):

        value = value.strip().lower()

        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError(
                "Email already registered."
            )

        return value

    def validate(self, attrs):

        password = attrs["password"]

        if password != attrs["confirm_password"]:
            raise serializers.ValidationError({
                "confirm_password": "Passwords do not match."
            })

        if not (
            any(c.isupper() for c in password)
            and any(c.islower() for c in password)
            and any(c.isdigit() for c in password)
            and any(not c.isalnum() and not c.isspace()
                    for c in password)
        ):
            raise serializers.ValidationError({
                "password": (
                    "Include uppercase, lowercase, "
                    "number and special character."
                )
            })

        user = User(
            username=attrs["username"],
            email=attrs["email"]
        )

        try:
            validate_password(password, user=user)
        except DjangoValidationError as error:
            raise serializers.ValidationError({
                "password": error.messages
            })

        return attrs

    def create(self, validated_data):

        validated_data.pop("confirm_password")

        return User.objects.create_user(
            **validated_data,
            is_owner=False,
            is_staff=False,
            is_superuser=False
        )


class LoginSerializer(TokenObtainPairSerializer):

    def validate(self, attrs):

        identifier = attrs.get("username", "").strip()

        if "@" in identifier:
            user = User.objects.filter(
                email__iexact=identifier
            ).first()
        else:
            user = User.objects.filter(
                username__iexact=identifier
            ).first()

        if user:
            attrs["username"] = user.username

        data = super().validate(attrs)

        data["user"] = UserSerializer(self.user).data

        return data