from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.test import TestCase

from .models import FriendRequest, Friendship
from .services import (
    send_friend_request,
    review_friend_request,
    are_friends,
    get_friends,
    get_pending_requests,
)

User = get_user_model()


class FriendshipServiceTests(TestCase):

    @classmethod
    def setUpTestData(cls):

        cls.owner = User.objects.create_user(
            username="test_owner",
            email="owner@example.com",
            is_owner=True,
        )

        cls.user_a = User.objects.create_user(
            username="test_user_a",
            email="a@example.com",
        )

        cls.user_b = User.objects.create_user(
            username="test_user_b",
            email="b@example.com",
        )

    def test_send_friend_request(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        self.assertEqual(request.status, "pending")
        self.assertEqual(Friendship.objects.count(), 0)

    def test_prevent_self_request(self):
        with self.assertRaises(ValidationError):
            send_friend_request(self.user_a, self.user_a)

    def test_prevent_duplicate_request(self):
        send_friend_request(self.user_a, self.user_b)

        with self.assertRaises(ValidationError):
            send_friend_request(self.user_a, self.user_b)

    def test_prevent_reverse_request(self):
        send_friend_request(self.user_a, self.user_b)

        with self.assertRaises(ValidationError):
            send_friend_request(self.user_b, self.user_a)

    def test_owner_approval(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        review_friend_request(
            self.owner, request.id, "accepted"
        )

        request.refresh_from_db()

        self.assertEqual(request.status, "accepted")
        self.assertEqual(request.reviewed_by, self.owner)
        self.assertIsNotNone(request.reviewed_at)
        self.assertEqual(Friendship.objects.count(), 1)

    def test_unauthorized_approval(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        with self.assertRaises(PermissionDenied):
            review_friend_request(
                self.user_b, request.id, "accepted"
            )

        request.refresh_from_db()
        self.assertEqual(request.status, "pending")
        self.assertEqual(Friendship.objects.count(), 0)

    def test_owner_rejection(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        review_friend_request(
            self.owner, request.id, "rejected"
        )

        request.refresh_from_db()

        self.assertEqual(request.status, "rejected")
        self.assertEqual(Friendship.objects.count(), 0)

    def test_unauthorized_rejection(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        with self.assertRaises(PermissionDenied):
            review_friend_request(
                self.user_a, request.id, "rejected"
            )

        request.refresh_from_db()
        self.assertEqual(request.status, "pending")

    def test_retry_after_rejection(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        review_friend_request(
            self.owner, request.id, "rejected"
        )

        new_request = send_friend_request(
            self.user_a, self.user_b
        )

        self.assertEqual(new_request.status, "pending")
        self.assertNotEqual(request.id, new_request.id)

    def test_mutual_friendship(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        review_friend_request(
            self.owner, request.id, "accepted"
        )

        self.assertTrue(
            are_friends(self.user_a, self.user_b)
        )

        self.assertTrue(
            are_friends(self.user_b, self.user_a)
        )

        self.assertIn(self.user_b, get_friends(self.user_a))
        self.assertIn(self.user_a, get_friends(self.user_b))

    def test_prevent_request_between_friends(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        review_friend_request(
            self.owner, request.id, "accepted"
        )

        with self.assertRaises(ValidationError):
            send_friend_request(self.user_a, self.user_b)

    def test_prevent_repeated_review(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        review_friend_request(
            self.owner, request.id, "accepted"
        )

        with self.assertRaises(ValidationError):
            review_friend_request(
                self.owner, request.id, "rejected"
            )

    def test_owner_pending_queue(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        self.assertIn(
            request, get_pending_requests(self.owner)
        )

    def test_unauthorized_pending_queue(self):
        with self.assertRaises(PermissionDenied):
            get_pending_requests(self.user_a)

    def test_invalid_decision(self):
        request = send_friend_request(
            self.user_a, self.user_b
        )

        with self.assertRaises(ValidationError):
            review_friend_request(
                self.owner, request.id, "invalid"
            )

from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken


class FriendshipAPITests(APITestCase):

    @classmethod
    def setUpTestData(cls):

        cls.owner = User.objects.create_user(
            username="api_owner",
            email="api_owner@example.com",
            is_owner=True
        )

        cls.user_a = User.objects.create_user(
            username="api_alex",
            email="api_alex@example.com"
        )

        cls.user_b = User.objects.create_user(
            username="api_john",
            email="api_john@example.com"
        )

        cls.outsider = User.objects.create_user(
            username="api_outsider",
            email="api_outsider@example.com"
        )

    def authenticate(self, user):

        token = RefreshToken.for_user(user).access_token

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {token}"
        )

    def make_request(self):

        self.authenticate(self.user_a)

        return self.client.post(
            "/api/friendships/request/",
            {"receiver_id": self.user_b.pk},
            format="json"
        )

    def review_request(self, request_id, decision):

        self.authenticate(self.owner)

        return self.client.post(
            f"/api/friendships/approvals/{request_id}/",
            {"decision": decision},
            format="json"
        )

    def test_unauthenticated_search(self):

        response = self.client.get(
            "/api/friendships/search/?q=alex"
        )

        self.assertEqual(response.status_code, 401)

    def test_user_search(self):

        self.authenticate(self.user_a)

        response = self.client.get(
            "/api/friendships/search/?q=john"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(
            response.data[0]["username"], "api_john"
        )
        self.assertNotIn("email", response.data[0])

    def test_empty_search(self):

        self.authenticate(self.user_a)

        response = self.client.get(
            "/api/friendships/search/?q="
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, [])

    def test_search_excludes_current_user(self):

        self.authenticate(self.user_a)

        response = self.client.get(
            "/api/friendships/search/?q=alex"
        )

        self.assertEqual(response.data, [])

    def test_send_friend_request(self):

        response = self.make_request()

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["status"], "pending")
        self.assertEqual(Friendship.objects.count(), 0)

    def test_duplicate_friend_request(self):

        self.make_request()

        response = self.make_request()

        self.assertEqual(response.status_code, 400)

    def test_self_friend_request(self):

        self.authenticate(self.user_a)

        response = self.client.post(
            "/api/friendships/request/",
            {"receiver_id": self.user_a.pk},
            format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_nonexistent_receiver(self):

        self.authenticate(self.user_a)

        response = self.client.post(
            "/api/friendships/request/",
            {"receiver_id": 999999},
            format="json"
        )

        self.assertEqual(response.status_code, 404)

    def test_owner_pending_approvals(self):

        self.make_request()
        self.authenticate(self.owner)

        response = self.client.get(
            "/api/friendships/approvals/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

    def test_unauthorized_pending_approvals(self):

        self.authenticate(self.user_a)

        response = self.client.get(
            "/api/friendships/approvals/"
        )

        self.assertEqual(response.status_code, 403)

    def test_owner_approval(self):

        request = self.make_request()

        response = self.review_request(
            request.data["id"], "accepted"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "accepted")
        self.assertEqual(Friendship.objects.count(), 1)

    def test_owner_rejection(self):

        request = self.make_request()

        response = self.review_request(
            request.data["id"], "rejected"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "rejected")
        self.assertEqual(Friendship.objects.count(), 0)

    def test_unauthorized_approval(self):

        request = self.make_request()

        self.authenticate(self.user_b)

        response = self.client.post(
            f"/api/friendships/approvals/{request.data['id']}/",
            {"decision": "accepted"},
            format="json"
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(Friendship.objects.count(), 0)

        self.assertEqual(
            FriendRequest.objects.get(
                pk=request.data["id"]
            ).status,
            "pending"
        )

    def test_mutual_friends_list(self):

        request = self.make_request()

        self.review_request(
            request.data["id"], "accepted"
        )

        for user, friend in [
            (self.user_a, self.user_b),
            (self.user_b, self.user_a)
        ]:

            self.authenticate(user)

            response = self.client.get(
                "/api/friendships/friends/"
            )

            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.data), 1)
            self.assertEqual(
                response.data[0]["id"], friend.pk
            )

    def test_friend_request_privacy(self):

        self.make_request()

        self.authenticate(self.outsider)

        response = self.client.get(
            "/api/friendships/requests/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, [])

class DirectoryLookupTests(APITestCase):
    def test_lookup_by_profile_fields(self):
        viewer = User.objects.create_user(username='viewer', email='viewer@example.org')
        member = User.objects.create_user(username='searchable', display_name='River Stone',
                                          email='contact@example.org')
        self.client.force_authenticate(user=viewer)
        for query in ['@Searchable', 'River Stone', 'CONTACT@example.org']:
            result = self.client.get('/api/friendships/search/', {'q': query})
            self.assertEqual(result.data[0]['id'], member.pk)
            self.assertNotIn('email', result.data[0])
        self.assertEqual(self.client.get('/api/friendships/search/', {'q': 'contact@'}).data, [])
