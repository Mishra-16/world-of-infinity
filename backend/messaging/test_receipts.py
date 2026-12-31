from django.contrib.auth import get_user_model

from channels.db import database_sync_to_async
from channels.testing import WebsocketCommunicator
from rest_framework_simplejwt.tokens import AccessToken

from config.asgi import application
from friendships.services import (
    send_friend_request,
    review_friend_request,
)
from messaging.models import PersonalMessage, ChatGroup
from messaging.services import (
    send_personal_message,
    mark_messages_as_read,
)
from messaging.test_websocket import WebSocketTestCase


User = get_user_model()


class WebSocketReceiptTests(WebSocketTestCase):

    def setUp(self):
        super().setUp()

        self.owner = User.objects.create_user(
            username="receipt_owner",
            email="receipt_owner@example.com",
            is_owner=True,
        )

        self.user_a = User.objects.create_user(
            username="receipt_a",
            email="receipt_a@example.com",
        )

        self.user_b = User.objects.create_user(
            username="receipt_b",
            email="receipt_b@example.com",
        )

        self.outsider = User.objects.create_user(
            username="receipt_outsider",
            email="receipt_outsider@example.com",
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

        await self.receive_event(
            communicator, "authenticated"
        )

        await self.receive_event(
            communicator, "presence_snapshot"
        )

        return communicator

    async def receive_event(self, communicator, event_type):
        for _ in range(10):
            event = await communicator.receive_json_from(
                timeout=2
            )

            if event["type"] == event_type:
                return event

        self.fail(f"Expected event: {event_type}")

    async def cleanup_connections(self):
        for communicator in self.connections:
            await communicator.disconnect()

    @database_sync_to_async
    def create_message(self, content):
        return send_personal_message(
            self.user_a,
            self.user_b,
            content,
        )

    @database_sync_to_async
    def get_message(self, message_id):
        return PersonalMessage.objects.get(
            pk=message_id
        )

    async def test_group_typing_scope(self):
        group = await ChatGroup.objects.acreate(name="Team", created_by=self.user_a)
        await group.members.aadd(self.user_a, self.user_b)
        try:
            sender = await self.connect_user(self.user_a)
            receiver = await self.connect_user(self.user_b)
            outsider = await self.connect_user(self.outsider)
            packet = {"type": "typing", "group_id": group.pk, "is_typing": True}
            await outsider.send_json_to(packet)
            self.assertTrue(await outsider.receive_nothing(timeout=0.15))
            for active in (True, False):
                await sender.send_json_to({**packet, "is_typing": active})
                event = await self.receive_event(receiver, "typing_update")
                self.assertEqual(event["group_id"], group.pk)
                self.assertEqual(event["user_id"], self.user_a.pk)
                self.assertEqual(event["is_typing"], active)
            self.assertTrue(await outsider.receive_nothing(timeout=0.15))
        finally:
            await self.cleanup_connections()

    async def test_typing_started_and_stopped(self):
        try:
            sender = await self.connect_user(self.user_a)
            receiver = await self.connect_user(self.user_b)

            await sender.send_json_to({
                "type": "typing",
                "receiver_id": self.user_b.pk,
                "is_typing": True,
            })

            started = await self.receive_event(
                receiver, "typing_update"
            )

            self.assertTrue(started["is_typing"])
            self.assertEqual(
                started["user_id"], self.user_a.pk
            )

            await sender.send_json_to({
                "type": "typing",
                "receiver_id": self.user_b.pk,
                "is_typing": False,
            })

            stopped = await self.receive_event(
                receiver, "typing_update"
            )

            self.assertFalse(stopped["is_typing"])
            self.assertEqual(
                started["source"], stopped["source"]
            )

        finally:
            await self.cleanup_connections()

    async def test_unauthorized_typing_rejected(self):
        try:
            receiver = await self.connect_user(self.user_a)
            outsider = await self.connect_user(self.outsider)

            await outsider.send_json_to({
                "type": "typing",
                "receiver_id": self.user_a.pk,
                "is_typing": True,
            })

            self.assertTrue(
                await receiver.receive_nothing(timeout=0.3)
            )

        finally:
            await self.cleanup_connections()

    async def test_delivery_receipt(self):
        try:
            sender = await self.connect_user(self.user_a)
            receiver = await self.connect_user(self.user_b)

            message = await self.create_message(
                "Delivery test"
            )

            await self.receive_event(
                sender, "personal_message"
            )

            await self.receive_event(
                receiver, "personal_message"
            )

            await receiver.send_json_to({
                "type": "delivery_ack",
                "message_id": message.pk,
            })

            receipt = await self.receive_event(
                sender, "personal_receipt"
            )

            self.assertEqual(
                receipt["message_id"], message.pk
            )
            self.assertTrue(receipt["is_delivered"])
            self.assertFalse(receipt["is_read"])

            saved = await self.get_message(message.pk)

            self.assertIsNotNone(saved.delivered_at)

        finally:
            await self.cleanup_connections()

    async def test_sender_cannot_acknowledge_delivery(self):
        try:
            sender = await self.connect_user(self.user_a)
            receiver = await self.connect_user(self.user_b)

            message = await self.create_message(
                "Unauthorized acknowledgement"
            )

            await self.receive_event(
                sender, "personal_message"
            )

            await self.receive_event(
                receiver, "personal_message"
            )

            await sender.send_json_to({
                "type": "delivery_ack",
                "message_id": message.pk,
            })

            self.assertTrue(
                await sender.receive_nothing(timeout=0.3)
            )

            saved = await self.get_message(message.pk)

            self.assertIsNone(saved.delivered_at)

        finally:
            await self.cleanup_connections()

    async def test_real_time_read_receipt(self):
        try:
            sender = await self.connect_user(self.user_a)
            receiver = await self.connect_user(self.user_b)

            message = await self.create_message(
                "Read receipt test"
            )

            await self.receive_event(
                sender, "personal_message"
            )

            await self.receive_event(
                receiver, "personal_message"
            )

            updated = await database_sync_to_async(
                mark_messages_as_read
            )(
                self.user_b,
                self.user_a,
                [message.pk],
            )

            self.assertEqual(updated, 1)

            receipt = await self.receive_event(
                sender, "personal_receipt"
            )

            self.assertTrue(receipt["is_delivered"])
            self.assertTrue(receipt["is_read"])

            saved = await self.get_message(message.pk)

            self.assertTrue(saved.is_read)

        finally:
            await self.cleanup_connections()