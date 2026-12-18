from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.test import TestCase

from friendships.services import (
    send_friend_request,
    review_friend_request,
)

from .models import PersonalMessage, ChatGroup, GroupMessage

from .services import (
    send_personal_message,
    get_personal_messages,
    mark_messages_as_read,
    get_unread_message_count,
    create_group,
    add_group_member,
    remove_group_member,
    send_group_message,
    get_group_messages,
    get_user_groups,
)

User = get_user_model()


class MessagingServiceTests(TestCase):

    @classmethod
    def setUpTestData(cls):

        cls.owner = User.objects.create_user(
            username="test_owner",
            email="owner@example.com",
            is_owner=True
        )

        cls.user_a = User.objects.create_user(
            username="user_a",
            email="a@example.com"
        )

        cls.user_b = User.objects.create_user(
            username="user_b",
            email="b@example.com"
        )

        cls.user_c = User.objects.create_user(
            username="user_c",
            email="c@example.com"
        )

        cls.outsider = User.objects.create_user(
            username="outsider",
            email="outsider@example.com"
        )

        for friend in [cls.user_b, cls.user_c]:

            request = send_friend_request(
                cls.user_a, friend
            )

            review_friend_request(
                cls.owner, request.id, "accepted"
            )

    # PERSONAL MESSAGING TESTS

    def test_send_personal_message(self):

        message = send_personal_message(
            self.user_a, self.user_b, "Hello"
        )

        self.assertEqual(message.content, "Hello")
        self.assertEqual(message.sender, self.user_a)
        self.assertEqual(message.receiver, self.user_b)
        self.assertEqual(PersonalMessage.objects.count(), 1)

    def test_message_non_friend(self):

        with self.assertRaises(PermissionDenied):
            send_personal_message(
                self.user_a, self.outsider, "Hello"
            )

    def test_self_messaging(self):

        with self.assertRaises(ValidationError):
            send_personal_message(
                self.user_a, self.user_a, "Hello"
            )

    def test_empty_message(self):

        with self.assertRaises(ValidationError):
            send_personal_message(
                self.user_a, self.user_b, "   "
            )

    def test_message_length_limit(self):

        with self.assertRaises(ValidationError):
            send_personal_message(
                self.user_a, self.user_b, "A" * 2001
            )

    def test_conversation_history(self):

        send_personal_message(
            self.user_a, self.user_b, "Hello"
        )

        send_personal_message(
            self.user_b, self.user_a, "Hi"
        )

        messages = get_personal_messages(
            self.user_a, self.user_b
        )

        self.assertEqual(
            list(messages.values_list("content", flat=True)),
            ["Hello", "Hi"]
        )

    def test_unauthorized_conversation_access(self):

        with self.assertRaises(PermissionDenied):
            get_personal_messages(
                self.outsider, self.user_a
            )

    def test_unread_message_count(self):

        send_personal_message(
            self.user_a, self.user_b, "Hello"
        )

        self.assertEqual(
            get_unread_message_count(self.user_b), 1
        )

    def test_mark_messages_as_read(self):

        message = send_personal_message(
            self.user_a, self.user_b, "Hello"
        )

        mark_messages_as_read(
            self.user_b, self.user_a
        )

        message.refresh_from_db()

        self.assertTrue(message.is_read)
        self.assertEqual(
            get_unread_message_count(self.user_b), 0
        )

    def test_inactive_user_messaging(self):

        self.user_a.is_active = False
        self.user_a.save(update_fields=["is_active"])

        with self.assertRaises(PermissionDenied):
            send_personal_message(
                self.user_a, self.user_b, "Hello"
            )

    # GROUP MESSAGING TESTS

    def make_group(self):

        return create_group(
            self.user_a,
            "Infinity Group",
            [self.user_b]
        )

    def test_create_group(self):

        group = self.make_group()

        self.assertEqual(group.name, "Infinity Group")
        self.assertEqual(group.created_by, self.user_a)
        self.assertEqual(ChatGroup.objects.count(), 1)

    def test_creator_automatically_added(self):

        group = self.make_group()

        self.assertIn(
            self.user_a, group.members.all()
        )

        self.assertEqual(group.members.count(), 2)

    def test_group_with_non_friend(self):

        with self.assertRaises(PermissionDenied):
            create_group(
                self.user_a,
                "Invalid Group",
                [self.outsider]
            )

    def test_empty_group_name(self):

        with self.assertRaises(ValidationError):
            create_group(
                self.user_a, "   ", [self.user_b]
            )

    def test_group_without_members(self):

        with self.assertRaises(ValidationError):
            create_group(
                self.user_a, "Empty Group", []
            )

    def test_add_group_member(self):

        group = self.make_group()

        add_group_member(
            self.user_a, group, self.user_c
        )

        self.assertIn(
            self.user_c, group.members.all()
        )

    def test_duplicate_group_member(self):

        group = self.make_group()

        with self.assertRaises(ValidationError):
            add_group_member(
                self.user_a, group, self.user_b
            )

    def test_unauthorized_member_addition(self):

        group = self.make_group()

        with self.assertRaises(PermissionDenied):
            add_group_member(
                self.user_b, group, self.user_c
            )

    def test_remove_group_member(self):

        group = self.make_group()

        remove_group_member(
            self.user_a, group, self.user_b
        )

        self.assertNotIn(
            self.user_b, group.members.all()
        )

    def test_prevent_creator_removal(self):

        group = self.make_group()

        with self.assertRaises(ValidationError):
            remove_group_member(
                self.user_a, group, self.user_a
            )

    def test_send_group_message(self):

        group = self.make_group()

        message = send_group_message(
            self.user_b, group, "Hello everyone"
        )

        self.assertEqual(
            message.content, "Hello everyone"
        )

        self.assertEqual(GroupMessage.objects.count(), 1)

    def test_unauthorized_group_messaging(self):

        group = self.make_group()

        with self.assertRaises(PermissionDenied):
            send_group_message(
                self.outsider, group, "Hello"
            )

    def test_group_message_history(self):

        group = self.make_group()

        send_group_message(
            self.user_a, group, "Hello"
        )

        messages = get_group_messages(
            self.user_b, group
        )

        self.assertEqual(messages.count(), 1)

    def test_unauthorized_group_history(self):

        group = self.make_group()

        with self.assertRaises(PermissionDenied):
            get_group_messages(
                self.outsider, group
            )

    def test_get_user_groups(self):

        group = self.make_group()

        self.assertIn(
            group, get_user_groups(self.user_b)
        )

        self.assertNotIn(
            group, get_user_groups(self.outsider)
        )


from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken


class PersonalMessagingAPITests(APITestCase):

    @classmethod
    def setUpTestData(cls):

        cls.owner = User.objects.create_user(
            username="api_owner",
            email="owner@example.com",
            is_owner=True
        )

        cls.user_a = User.objects.create_user(
            username="api_alex",
            email="alex@example.com"
        )

        cls.user_b = User.objects.create_user(
            username="api_john",
            email="john@example.com"
        )

        cls.outsider = User.objects.create_user(
            username="api_outsider",
            email="outsider@example.com"
        )

        request = send_friend_request(
            cls.user_a, cls.user_b
        )

        review_friend_request(
            cls.owner, request.id, "accepted"
        )

    def authenticate(self, user):

        token = RefreshToken.for_user(user).access_token

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {token}"
        )

    def send_message(self, sender, receiver, content):

        self.authenticate(sender)

        return self.client.post(
            f"/api/messaging/personal/{receiver.pk}/",
            {"content": content},
            format="json"
        )

    def test_unauthenticated_messaging(self):

        response = self.client.post(
            f"/api/messaging/personal/{self.user_b.pk}/",
            {"content": "Hello"},
            format="json"
        )

        self.assertEqual(response.status_code, 401)

    def test_send_personal_message(self):

        response = self.send_message(
            self.user_a, self.user_b, "Hello"
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["content"], "Hello")
        self.assertEqual(PersonalMessage.objects.count(), 1)

    def test_message_non_friend(self):

        response = self.send_message(
            self.user_a, self.outsider, "Hello"
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(PersonalMessage.objects.count(), 0)

    def test_self_messaging(self):

        response = self.send_message(
            self.user_a, self.user_a, "Hello"
        )

        self.assertEqual(response.status_code, 400)

    def test_empty_message(self):

        response = self.send_message(
            self.user_a, self.user_b, "   "
        )

        self.assertEqual(response.status_code, 400)

    def test_message_length_limit(self):

        response = self.send_message(
            self.user_a, self.user_b, "A" * 2001
        )

        self.assertEqual(response.status_code, 400)

    def test_maximum_valid_message_length(self):

        response = self.send_message(
            self.user_a, self.user_b, "A" * 2000
        )

        self.assertEqual(response.status_code, 201)

    def test_conversation_history(self):

        self.send_message(
            self.user_a, self.user_b, "Hello"
        )

        self.send_message(
            self.user_b, self.user_a, "Hi"
        )

        self.authenticate(self.user_a)

        response = self.client.get(
            f"/api/messaging/personal/{self.user_b.pk}/"
        )

        self.assertEqual(response.status_code, 200)

        self.assertEqual(
            [message["content"] for message in response.data],
            ["Hello", "Hi"]
        )

    def test_unauthorized_conversation_access(self):

        self.send_message(
            self.user_a, self.user_b, "Private message"
        )

        self.authenticate(self.outsider)

        response = self.client.get(
            f"/api/messaging/personal/{self.user_a.pk}/"
        )

        self.assertEqual(response.status_code, 403)

    def test_unread_message_count(self):

        self.send_message(
            self.user_a, self.user_b, "Hello"
        )

        self.authenticate(self.user_b)

        response = self.client.get(
            "/api/messaging/unread/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["unread_count"], 1)

    def test_mark_messages_as_read(self):

        self.send_message(
            self.user_a, self.user_b, "Hello"
        )

        self.authenticate(self.user_b)

        response = self.client.post(
            f"/api/messaging/personal/{self.user_a.pk}/read/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["updated_count"], 1)
        self.assertTrue(PersonalMessage.objects.get().is_read)

    def test_unauthorized_read_status_update(self):

        self.send_message(
            self.user_a, self.user_b, "Hello"
        )

        self.authenticate(self.outsider)

        response = self.client.post(
            f"/api/messaging/personal/{self.user_a.pk}/read/"
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(PersonalMessage.objects.get().is_read)

    def test_nonexistent_receiver(self):

        self.authenticate(self.user_a)

        response = self.client.post(
            "/api/messaging/personal/999999/",
            {"content": "Hello"},
            format="json"
        )

        self.assertEqual(response.status_code, 404)

    def test_prevent_sender_impersonation(self):

        self.authenticate(self.user_a)

        response = self.client.post(
            f"/api/messaging/personal/{self.user_b.pk}/",
            {
                "content": "Hello",
                "sender": self.owner.pk
            },
            format="json"
        )

        self.assertEqual(response.status_code, 201)

        message = PersonalMessage.objects.get()

        self.assertEqual(message.sender, self.user_a)

    def test_message_user_privacy(self):

        response = self.send_message(
            self.user_a, self.user_b, "Hello"
        )

        self.assertEqual(response.status_code, 201)
        self.assertNotIn("email", response.data["sender"])
        self.assertNotIn("email", response.data["receiver"])
        self.assertNotIn("password", response.data["sender"])

class GroupMessagingAPITests(APITestCase):

    @classmethod
    def setUpTestData(cls):

        cls.owner = User.objects.create_user(
            username="api_owner",
            email="owner@example.com",
            is_owner=True
        )

        cls.user_a = User.objects.create_user(
            username="api_alex",
            email="alex@example.com"
        )

        cls.user_b = User.objects.create_user(
            username="api_john",
            email="john@example.com"
        )

        cls.user_c = User.objects.create_user(
            username="api_sarah",
            email="sarah@example.com"
        )

        cls.outsider = User.objects.create_user(
            username="api_outsider",
            email="outsider@example.com"
        )

        for friend in [cls.user_b, cls.user_c]:

            request = send_friend_request(
                cls.user_a, friend
            )

            review_friend_request(
                cls.owner, request.id, "accepted"
            )

    def authenticate(self, user):

        token = RefreshToken.for_user(user).access_token

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {token}"
        )

    def make_group(self):

        self.authenticate(self.user_a)

        response = self.client.post(
            "/api/messaging/groups/",
            {
                "name": "Infinity Group",
                "member_ids": [self.user_b.pk]
            },
            format="json"
        )

        self.assertEqual(response.status_code, 201)

        return response.data["id"]

    def test_unauthenticated_group_access(self):

        response = self.client.get(
            "/api/messaging/groups/"
        )

        self.assertEqual(response.status_code, 401)

    def test_create_group(self):

        group_id = self.make_group()

        group = ChatGroup.objects.get(pk=group_id)

        self.assertEqual(group.name, "Infinity Group")
        self.assertEqual(group.created_by, self.user_a)
        self.assertEqual(group.members.count(), 2)

    def test_creator_automatically_added(self):

        group_id = self.make_group()

        group = ChatGroup.objects.get(pk=group_id)

        self.assertIn(
            self.user_a, group.members.all()
        )

    def test_group_with_non_friend(self):

        self.authenticate(self.user_a)

        response = self.client.post(
            "/api/messaging/groups/",
            {
                "name": "Invalid Group",
                "member_ids": [self.outsider.pk]
            },
            format="json"
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(ChatGroup.objects.count(), 0)

    def test_empty_group_name(self):

        self.authenticate(self.user_a)

        response = self.client.post(
            "/api/messaging/groups/",
            {
                "name": "   ",
                "member_ids": [self.user_b.pk]
            },
            format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_group_without_members(self):

        self.authenticate(self.user_a)

        response = self.client.post(
            "/api/messaging/groups/",
            {
                "name": "Empty Group",
                "member_ids": []
            },
            format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_group_list(self):

        group_id = self.make_group()

        self.authenticate(self.user_b)

        response = self.client.get(
            "/api/messaging/groups/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], group_id)

    def test_group_list_privacy(self):

        self.make_group()

        self.authenticate(self.outsider)

        response = self.client.get(
            "/api/messaging/groups/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, [])

    def test_add_group_member(self):

        group_id = self.make_group()

        response = self.client.post(
            f"/api/messaging/groups/{group_id}/members/",
            {"member_id": self.user_c.pk},
            format="json"
        )

        self.assertEqual(response.status_code, 200)

        group = ChatGroup.objects.get(pk=group_id)

        self.assertIn(
            self.user_c, group.members.all()
        )

    def test_duplicate_group_member(self):

        group_id = self.make_group()

        response = self.client.post(
            f"/api/messaging/groups/{group_id}/members/",
            {"member_id": self.user_b.pk},
            format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_unauthorized_member_addition(self):

        group_id = self.make_group()

        self.authenticate(self.user_b)

        response = self.client.post(
            f"/api/messaging/groups/{group_id}/members/",
            {"member_id": self.user_c.pk},
            format="json"
        )

        self.assertEqual(response.status_code, 404)

    def test_remove_group_member(self):

        group_id = self.make_group()

        response = self.client.delete(
            f"/api/messaging/groups/{group_id}/members/"
            f"{self.user_b.pk}/"
        )

        self.assertEqual(response.status_code, 204)

        group = ChatGroup.objects.get(pk=group_id)

        self.assertNotIn(
            self.user_b, group.members.all()
        )

    def test_prevent_creator_removal(self):

        group_id = self.make_group()

        response = self.client.delete(
            f"/api/messaging/groups/{group_id}/members/"
            f"{self.user_a.pk}/"
        )

        self.assertEqual(response.status_code, 400)

    def test_send_group_message(self):

        group_id = self.make_group()

        self.authenticate(self.user_b)

        response = self.client.post(
            f"/api/messaging/groups/{group_id}/messages/",
            {"content": "Hello everyone"},
            format="json"
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(GroupMessage.objects.count(), 1)

    def test_unauthorized_group_messaging(self):

        group_id = self.make_group()

        self.authenticate(self.outsider)

        response = self.client.post(
            f"/api/messaging/groups/{group_id}/messages/",
            {"content": "Unauthorized message"},
            format="json"
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(GroupMessage.objects.count(), 0)

    def test_group_message_history(self):

        group_id = self.make_group()

        self.client.post(
            f"/api/messaging/groups/{group_id}/messages/",
            {"content": "Welcome everyone"},
            format="json"
        )

        self.authenticate(self.user_b)

        response = self.client.get(
            f"/api/messaging/groups/{group_id}/messages/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(
            response.data[0]["content"],
            "Welcome everyone"
        )

    def test_unauthorized_group_history(self):

        group_id = self.make_group()

        self.authenticate(self.outsider)

        response = self.client.get(
            f"/api/messaging/groups/{group_id}/messages/"
        )

        self.assertEqual(response.status_code, 403)

    def test_removed_member_access(self):

        group_id = self.make_group()

        self.client.delete(
            f"/api/messaging/groups/{group_id}/members/"
            f"{self.user_b.pk}/"
        )

        self.authenticate(self.user_b)

        response = self.client.get(
            f"/api/messaging/groups/{group_id}/messages/"
        )

        self.assertEqual(response.status_code, 403)

    def test_group_message_length_limit(self):

        group_id = self.make_group()

        response = self.client.post(
            f"/api/messaging/groups/{group_id}/messages/",
            {"content": "A" * 2001},
            format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_prevent_group_sender_impersonation(self):

        group_id = self.make_group()

        self.authenticate(self.user_b)

        response = self.client.post(
            f"/api/messaging/groups/{group_id}/messages/",
            {
                "content": "Hello",
                "sender": self.owner.pk
            },
            format="json"
        )

        self.assertEqual(response.status_code, 201)

        message = GroupMessage.objects.get()

        self.assertEqual(message.sender, self.user_b)