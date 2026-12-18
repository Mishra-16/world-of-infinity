from django.contrib.auth import get_user_model
from django.test import TransactionTestCase

from channels.testing import WebsocketCommunicator
from rest_framework_simplejwt.tokens import AccessToken

from config.asgi import application


User = get_user_model()


class WebSocketAuthenticationTests(TransactionTestCase):

    def setUp(self):
        self.user = User.objects.create_user(
            username="ws_test_user",
            email="ws_test@example.com",
        )

        self.token = str(
            AccessToken.for_user(self.user)
        )

    def create_communicator(self):
        return WebsocketCommunicator(
            application,
            "/ws/chat/",
            headers=[
                (b"origin", b"http://localhost:5173")
            ],
        )

    async def test_valid_authentication(self):
        communicator = self.create_communicator()

        connected, _ = await communicator.connect()

        try:
            self.assertTrue(connected)

            await communicator.send_json_to({
                "type": "authenticate",
                "token": self.token,
            })

            response = await communicator.receive_json_from()

            self.assertEqual(
                response["type"], "authenticated"
            )

            self.assertEqual(
                response["username"], self.user.username
            )

        finally:
            await communicator.disconnect()

    async def test_invalid_token(self):
        communicator = self.create_communicator()

        connected, _ = await communicator.connect()

        try:
            self.assertTrue(connected)

            await communicator.send_json_to({
                "type": "authenticate",
                "token": "invalid-token",
            })

            response = await communicator.receive_output()

            self.assertEqual(
                response["type"], "websocket.close"
            )

            self.assertEqual(response["code"], 4401)

        finally:
            await communicator.disconnect()

    async def test_unauthenticated_message(self):
        communicator = self.create_communicator()

        connected, _ = await communicator.connect()

        try:
            self.assertTrue(connected)

            await communicator.send_json_to({
                "type": "ping",
            })

            response = await communicator.receive_output()

            self.assertEqual(
                response["type"], "websocket.close"
            )

            self.assertEqual(response["code"], 4401)

        finally:
            await communicator.disconnect()

    async def test_invalid_origin(self):
        communicator = WebsocketCommunicator(
            application,
            "/ws/chat/",
            headers=[
                (b"origin", b"https://unauthorized.example.com")
            ],
        )

        connected, _ = await communicator.connect()

        try:
            self.assertFalse(connected)
        finally:
            await communicator.disconnect()

from channels.db import database_sync_to_async
from channels.layers import get_channel_layer
from django.test import TransactionTestCase
from django.core.exceptions import PermissionDenied
from django.contrib.auth import get_user_model
from rest_framework_simplejwt.tokens import AccessToken
from channels.testing import WebsocketCommunicator

from config.asgi import application
from friendships.services import (
    send_friend_request,
    review_friend_request,
)
from messaging.services import send_personal_message
from messaging.models import PersonalMessage
from messaging.events import user_channel_group


class WebSocketPersonalMessagingTests(TransactionTestCase):

    def setUp(self):
        User = get_user_model()

        self.owner = User.objects.create_user(
            username="personal_owner",
            email="personal_owner@example.com",
            is_owner=True,
        )

        self.sender = User.objects.create_user(
            username="personal_sender",
            email="personal_sender@example.com",
        )

        self.receiver = User.objects.create_user(
            username="personal_receiver",
            email="personal_receiver@example.com",
        )

        self.outsider = User.objects.create_user(
            username="personal_outsider",
            email="personal_outsider@example.com",
        )

        request = send_friend_request(
            self.sender, self.receiver
        )

        review_friend_request(
            self.owner, request.id, "accepted"
        )

    async def connect_user(self, user):
        communicator = WebsocketCommunicator(
            application,
            "/ws/chat/",
            headers=[
                (b"origin", b"http://localhost:5173")
            ],
        )

        connected, _ = await communicator.connect()
        self.assertTrue(connected)

        token = await database_sync_to_async(
            lambda: str(AccessToken.for_user(user))
        )()

        await communicator.send_json_to({
            "type": "authenticate",
            "token": token,
        })

        response = await communicator.receive_json_from()
        self.assertEqual(
            response["type"], "authenticated"
        )

        snapshot = await communicator.receive_json_from()
        self.assertEqual(
            snapshot["type"], "presence_snapshot"
        )

        return communicator

    async def receive_personal_message(self, socket):
        while True:
            event = await socket.receive_json_from(
                timeout=2
            )

            if event["type"] == "personal_message":
                return event["message"]

            self.assertEqual(
                event["type"], "presence_update"
            )

    async def test_personal_message_delivery(self):
        sender_socket = await self.connect_user(
            self.sender
        )

        receiver_socket = await self.connect_user(
            self.receiver
        )

        try:
            message = await database_sync_to_async(
                send_personal_message
            )(
                self.sender,
                self.receiver,
                "Real-time personal message",
            )

            sender_event = await self.receive_personal_message(
                sender_socket
            )

            receiver_event = await self.receive_personal_message(
                receiver_socket
            )

            self.assertEqual(sender_event["id"], message.id)
            self.assertEqual(receiver_event["id"], message.id)

            self.assertEqual(
                receiver_event["content"],
                "Real-time personal message",
            )

            exists = await database_sync_to_async(
                PersonalMessage.objects.filter(
                    pk=message.id
                ).exists
            )()

            self.assertTrue(exists)

        finally:
            await receiver_socket.disconnect()
            await sender_socket.disconnect()

    async def test_outsider_cannot_receive_message(self):
        outsider_socket = await self.connect_user(
            self.outsider
        )

        try:
            message = await database_sync_to_async(
                send_personal_message
            )(
                self.sender,
                self.receiver,
                "Private message",
            )

            self.assertTrue(
                await outsider_socket.receive_nothing(
                    timeout=0.2
                )
            )

            channel_layer = get_channel_layer()

            await channel_layer.group_send(
                user_channel_group(self.outsider.pk),
                {
                    "type": "personal.message",
                    "message_id": message.id,
                },
            )

            self.assertTrue(
                await outsider_socket.receive_nothing(
                    timeout=0.2
                )
            )

        finally:
            await outsider_socket.disconnect()

    async def test_non_friend_message_rejected(self):
        with self.assertRaises(PermissionDenied):
            await database_sync_to_async(
                send_personal_message
            )(
                self.sender,
                self.outsider,
                "Unauthorized message",
            )

        count = await database_sync_to_async(
            PersonalMessage.objects.count
        )()

        self.assertEqual(count, 0)

from messaging.models import GroupMessage
from messaging.services import (
    create_group,
    remove_group_member,
    send_group_message,
)


class WebSocketGroupMessagingTests(TransactionTestCase):

    def setUp(self):
        User = get_user_model()

        self.owner = User.objects.create_user(
            username="group_owner",
            email="group_owner@example.com",
            is_owner=True,
        )

        self.creator = User.objects.create_user(
            username="group_creator",
            email="group_creator@example.com",
        )

        self.member = User.objects.create_user(
            username="group_member",
            email="group_member@example.com",
        )

        self.outsider = User.objects.create_user(
            username="group_outsider",
            email="group_outsider@example.com",
        )

        request = send_friend_request(
            self.creator, self.member
        )

        review_friend_request(
            self.owner, request.id, "accepted"
        )

        self.group = create_group(
            self.creator,
            "Infinity Test Group",
            [self.member],
        )

    async def connect_user(self, user):
        communicator = WebsocketCommunicator(
            application,
            "/ws/chat/",
            headers=[
                (b"origin", b"http://localhost:5173")
            ],
        )

        connected, _ = await communicator.connect()
        self.assertTrue(connected)

        token = await database_sync_to_async(
            lambda: str(AccessToken.for_user(user))
        )()

        await communicator.send_json_to({
            "type": "authenticate",
            "token": token,
        })

        response = await communicator.receive_json_from()
        self.assertEqual(
            response["type"], "authenticated"
        )

        snapshot = await communicator.receive_json_from()
        self.assertEqual(
            snapshot["type"], "presence_snapshot"
        )

        return communicator

    async def receive_group_message(self, socket):
        while True:
            event = await socket.receive_json_from(
                timeout=2
            )

            if event["type"] == "group_message":
                return event["message"]

            self.assertEqual(
                event["type"], "presence_update"
            )

    async def test_group_message_delivery(self):
        creator_socket = await self.connect_user(
            self.creator
        )

        member_socket = await self.connect_user(
            self.member
        )

        try:
            message = await database_sync_to_async(
                send_group_message
            )(
                self.creator,
                self.group,
                "Real-time group message",
            )

            creator_event = await self.receive_group_message(
                creator_socket
            )

            member_event = await self.receive_group_message(
                member_socket
            )

            self.assertEqual(
                creator_event["id"], message.id
            )

            self.assertEqual(
                member_event["id"], message.id
            )

            self.assertEqual(
                member_event["group"], self.group.id
            )

            self.assertEqual(
                member_event["content"],
                "Real-time group message",
            )

            exists = await database_sync_to_async(
                GroupMessage.objects.filter(
                    pk=message.id
                ).exists
            )()

            self.assertTrue(exists)

        finally:
            await member_socket.disconnect()
            await creator_socket.disconnect()

    async def test_outsider_cannot_receive_group_message(self):
        outsider_socket = await self.connect_user(
            self.outsider
        )

        try:
            message = await database_sync_to_async(
                send_group_message
            )(
                self.creator,
                self.group,
                "Private group message",
            )

            self.assertTrue(
                await outsider_socket.receive_nothing(
                    timeout=0.2
                )
            )

            await get_channel_layer().group_send(
                user_channel_group(self.outsider.pk),
                {
                    "type": "group.message",
                    "message_id": message.id,
                },
            )

            self.assertTrue(
                await outsider_socket.receive_nothing(
                    timeout=0.2
                )
            )

        finally:
            await outsider_socket.disconnect()

    async def test_removed_member_cannot_receive_message(self):
        member_socket = await self.connect_user(
            self.member
        )

        try:
            await database_sync_to_async(
                remove_group_member
            )(
                self.creator,
                self.group,
                self.member,
            )

            message = await database_sync_to_async(
                send_group_message
            )(
                self.creator,
                self.group,
                "Message after member removal",
            )

            self.assertTrue(
                await member_socket.receive_nothing(
                    timeout=0.2
                )
            )

            await get_channel_layer().group_send(
                user_channel_group(self.member.pk),
                {
                    "type": "group.message",
                    "message_id": message.id,
                },
            )

            self.assertTrue(
                await member_socket.receive_nothing(
                    timeout=0.2
                )
            )

        finally:
            await member_socket.disconnect()

    async def test_non_member_message_rejected(self):
        with self.assertRaises(PermissionDenied):
            await database_sync_to_async(
                send_group_message
            )(
                self.outsider,
                self.group,
                "Unauthorized group message",
            )

        count = await database_sync_to_async(
            GroupMessage.objects.count
        )()

        self.assertEqual(count, 0)

from messaging.presence import is_user_online


class WebSocketPresenceTests(TransactionTestCase):

    def setUp(self):
        self.owner = User.objects.create_user(
            username="presence_owner",
            email="presence_owner@example.com",
            is_owner=True,
        )

        self.user_a = User.objects.create_user(
            username="presence_a",
            email="presence_a@example.com",
        )

        self.user_b = User.objects.create_user(
            username="presence_b",
            email="presence_b@example.com",
        )

        self.outsider = User.objects.create_user(
            username="presence_outsider",
            email="presence_outsider@example.com",
        )

        request = send_friend_request(
            self.user_a, self.user_b
        )

        review_friend_request(
            self.owner, request.id, "accepted"
        )

        self.connections = []

    async def connect_user(self, user):
        communicator = WebsocketCommunicator(
            application,
            "/ws/chat/",
            headers=[
                (b"origin", b"http://localhost:5173")
            ],
        )

        connected, _ = await communicator.connect()
        self.connections.append(communicator)
        self.assertTrue(connected)

        await communicator.send_json_to({
            "type": "authenticate",
            "token": str(AccessToken.for_user(user)),
        })

        response = await communicator.receive_json_from()
        self.assertEqual(response["type"], "authenticated")

        snapshot = await communicator.receive_json_from()
        self.assertEqual(snapshot["type"], "presence_snapshot")

        return communicator, snapshot["users"]

    async def disconnect_user(self, communicator):
        await communicator.disconnect()
        self.connections.remove(communicator)

    async def cleanup_connections(self):
        for communicator in self.connections[:]:
            await self.disconnect_user(communicator)

    async def test_online_presence(self):
        try:
            observer, _ = await self.connect_user(self.user_a)
            await self.connect_user(self.user_b)

            event = await observer.receive_json_from()

            self.assertEqual(event, {
                "type": "presence_update",
                "user_id": self.user_b.pk,
                "is_online": True,
            })

            self.assertTrue(is_user_online(self.user_b.pk))
        finally:
            await self.cleanup_connections()

    async def test_offline_presence(self):
        try:
            observer, _ = await self.connect_user(self.user_a)
            target, _ = await self.connect_user(self.user_b)

            await observer.receive_json_from()
            await self.disconnect_user(target)

            event = await observer.receive_json_from()

            self.assertEqual(event, {
                "type": "presence_update",
                "user_id": self.user_b.pk,
                "is_online": False,
            })

            self.assertFalse(is_user_online(self.user_b.pk))
        finally:
            await self.cleanup_connections()

    async def test_multiple_connections(self):
        try:
            observer, _ = await self.connect_user(self.user_a)
            first, _ = await self.connect_user(self.user_b)

            await observer.receive_json_from()

            second, _ = await self.connect_user(self.user_b)

            self.assertTrue(
                await observer.receive_nothing(timeout=0.2)
            )

            await self.disconnect_user(first)

            self.assertTrue(is_user_online(self.user_b.pk))

            self.assertTrue(
                await observer.receive_nothing(timeout=0.2)
            )

            await self.disconnect_user(second)

            event = await observer.receive_json_from()

            self.assertEqual(event, {
                "type": "presence_update",
                "user_id": self.user_b.pk,
                "is_online": False,
            })

            self.assertFalse(is_user_online(self.user_b.pk))
        finally:
            await self.cleanup_connections()

    async def test_presence_snapshot(self):
        try:
            await self.connect_user(self.outsider)

            first, snapshot = await self.connect_user(
                self.user_a
            )

            self.assertEqual(snapshot, [{
                "user_id": self.user_b.pk,
                "is_online": False,
            }])

            await self.connect_user(self.user_b)
            await first.receive_json_from()

            _, snapshot = await self.connect_user(
                self.user_a
            )

            self.assertEqual(snapshot, [{
                "user_id": self.user_b.pk,
                "is_online": True,
            }])
        finally:
            await self.cleanup_connections()

    async def test_unauthorized_presence_access(self):
        try:
            outsider, snapshot = await self.connect_user(
                self.outsider
            )

            self.assertEqual(snapshot, [])

            await self.connect_user(self.user_b)

            self.assertTrue(
                await outsider.receive_nothing(timeout=0.2)
            )

            await get_channel_layer().group_send(
                user_channel_group(self.outsider.pk),
                {
                    "type": "presence.update",
                    "user_id": self.user_b.pk,
                    "is_online": True,
                },
            )

            self.assertTrue(
                await outsider.receive_nothing(timeout=0.2)
            )
        finally:
            await self.cleanup_connections()