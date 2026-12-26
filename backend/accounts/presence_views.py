from django.contrib.auth import get_user_model

from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView


User = get_user_model()


class PresencePrivacySerializer(serializers.Serializer):

    show_online_status = serializers.BooleanField()


class PresencePrivacyView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        return Response({
            "show_online_status":
                request.user.show_online_status
        })

    def patch(self, request):

        serializer = PresencePrivacySerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        show_online_status = serializer.validated_data[
            "show_online_status"
        ]

        User.objects.filter(
            pk=request.user.pk
        ).update(
            show_online_status=show_online_status
        )

        return Response({
            "show_online_status": show_online_status,
            "message": "Privacy preferences updated."
        })