import secrets

from io import BytesIO
from uuid import uuid4

from PIL import Image, ImageOps

from django.core.files.base import ContentFile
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
            "about",
            "is_owner",
            "profile_picture",
        ]
        read_only_fields = fields


class ProfileUpdateSerializer(serializers.ModelSerializer):

    username = serializers.CharField(
        required=False,
        max_length=150,
        trim_whitespace=True
    )

    display_name = serializers.CharField(
        required=False,
        max_length=100,
        allow_blank=True,
        trim_whitespace=True
    )

    about = serializers.CharField(
        required=False,
        max_length=160,
        allow_blank=True,
        trim_whitespace=True
    )

    class Meta:
        model = User
        fields = [
            "username",
            "display_name",
            "about",
        ]

    def validate_username(self, value):

        # Allow the existing username to remain unchanged.
        if value == self.instance.username:
            return value

        if not 3 <= len(value) <= 20:
            raise serializers.ValidationError(
                "Username must contain 3 to 20 characters."
            )

        if not all(
            char.isascii() and (
                char.isalnum() or char == "_"
            )
            for char in value
        ):
            raise serializers.ValidationError(
                "Use only letters, numbers and underscores."
            )

        if User.objects.filter(
            username__iexact=value
        ).exclude(
            pk=self.instance.pk
        ).exists():
            raise serializers.ValidationError(
                "Username already exists."
            )

        return value

    def update(self, instance, validated_data):

        changed_fields = []

        for field in ("username", "display_name", "about"):

            if field in validated_data:

                value = validated_data[field]

                if getattr(instance, field) != value:

                    setattr(instance, field, value)
                    changed_fields.append(field)

        if changed_fields:

            instance.save(
                update_fields=changed_fields
            )

        return instance


class ProfilePictureSerializer(serializers.Serializer):

    profile_picture = serializers.FileField(
        allow_empty_file=False
    )

    def validate_profile_picture(self, value):

        if value.size > 5 * 1024 * 1024:
            raise serializers.ValidationError(
                "Image must be smaller than or equal to 5 MB."
            )

        try:
            value.seek(0)

            with Image.open(value) as image:

                if image.format not in {
                    "JPEG", "PNG", "WEBP"
                }:
                    raise serializers.ValidationError(
                        "Only JPEG, PNG and WebP are supported."
                    )

                if image.width > 4096 or image.height > 4096:
                    raise serializers.ValidationError(
                        "Maximum image dimensions are 4096 × 4096."
                    )

                if getattr(image, "is_animated", False):
                    raise serializers.ValidationError(
                        "Animated images are not supported."
                    )

                image = ImageOps.exif_transpose(image)

                image.thumbnail(
                    (1024, 1024),
                    Image.Resampling.LANCZOS
                )

                clean_image = Image.new(
                    "RGBA",
                    image.size
                )

                clean_image.paste(
                    image.convert("RGBA")
                )

                output = BytesIO()

                clean_image.save(
                    output,
                    format="PNG"
                )

        except (OSError, ValueError, Image.DecompressionBombError):
            raise serializers.ValidationError(
                "Invalid or damaged image file."
            )

        return ContentFile(
            output.getvalue(),
            name=f"{uuid4().hex}.png"
        )


class RegisterSerializer(serializers.ModelSerializer):

    identifier = serializers.CharField(
        required=False,
        write_only=True,
        max_length=254
    )

    username = serializers.CharField(
        required=False,
        max_length=150
    )

    email = serializers.EmailField(
        required=False,
        max_length=254
    )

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
            "identifier",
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
            char.isascii() and (
                char.isalnum() or char == "_"
            )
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

        if User.objects.filter(
            email__iexact=value
        ).exists():
            raise serializers.ValidationError(
                "Email already registered."
            )

        return value

    def generate_username(self):

        while True:

            username = f"user_{secrets.token_hex(7)}"

            if not User.objects.filter(
                username__iexact=username
            ).exists():

                return username

    def validate(self, attrs):

        identifier = attrs.pop("identifier", None)

        if identifier is not None:

            if "username" in attrs or "email" in attrs:
                raise serializers.ValidationError({
                    "identifier": (
                        "Provide either an identifier "
                        "or the legacy username and email fields."
                    )
                })

            identifier = identifier.strip()

            if "@" in identifier:

                try:

                    email = serializers.EmailField(
                        max_length=254
                    ).run_validation(identifier)

                    attrs["email"] = self.validate_email(email)

                except serializers.ValidationError as error:

                    raise serializers.ValidationError({
                        "identifier": error.detail
                    })

                attrs["username"] = self.generate_username()

            else:

                if len(identifier) > 20:

                    raise serializers.ValidationError({
                        "identifier": (
                            "Username must contain 3–20 characters."
                        )
                    })

                try:

                    attrs["username"] = self.validate_username(
                        identifier
                    )

                except serializers.ValidationError as error:

                    raise serializers.ValidationError({
                        "identifier": error.detail
                    })

                attrs["email"] = None

        else:

            missing = {}

            if not attrs.get("username"):
                missing["username"] = "Username is required."

            if not attrs.get("email"):
                missing["email"] = "Email is required."

            if missing:
                raise serializers.ValidationError(missing)

        password = attrs["password"]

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
                "password": (
                    "Include uppercase, lowercase, "
                    "number and special character."
                )
            })

        user = User(
            username=attrs["username"],
            email=attrs.get("email")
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

        identifier = attrs.get(
            "username", ""
        ).strip()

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

        data["user"] = UserSerializer(
            self.user,
            context=self.context
        ).data

        return data