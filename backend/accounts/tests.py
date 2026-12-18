from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from rest_framework import status
from django.core.cache import cache

User = get_user_model()


class AuthenticationAPITests(APITestCase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.addCleanup(cache.clear)

    @classmethod
    def setUpTestData(cls):

        cls.owner = User.objects.create_user(
            username="test_owner",
            email="owner@example.com",
            password="Owner@Secure123",
            is_owner=True,
            is_staff=True,
            is_superuser=True
        )

        cls.user = User.objects.create_user(
            username="test_user",
            email="user@example.com",
            password="User@Secure123"
        )

    def registration_data(self):

        return {
            "username": "new_user",
            "email": "new@example.com",
            "display_name": "New User",
            "password": "New@Secure123",
            "confirm_password": "New@Secure123"
        }

    def login(self, identifier, password):

        return self.client.post(
            "/api/auth/login/",
            {
                "username": identifier,
                "password": password
            },
            format="json"
        )

    # REGISTRATION TESTS

    def test_successful_registration(self):

        response = self.client.post(
            "/api/auth/register/",
            self.registration_data(),
            format="json"
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED
        )

        self.assertTrue(
            User.objects.filter(username="new_user").exists()
        )

    def test_password_is_hashed(self):

        self.client.post(
            "/api/auth/register/",
            self.registration_data(),
            format="json"
        )

        user = User.objects.get(username="new_user")

        self.assertNotEqual(
            user.password, "New@Secure123"
        )

        self.assertTrue(
            user.check_password("New@Secure123")
        )

    def test_duplicate_username(self):

        data = self.registration_data()
        data["username"] = "test_user"

        response = self.client.post(
            "/api/auth/register/", data, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_duplicate_email(self):

        data = self.registration_data()
        data["email"] = "user@example.com"

        response = self.client.post(
            "/api/auth/register/", data, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_invalid_email(self):

        data = self.registration_data()
        data["email"] = "invalid-email"

        response = self.client.post(
            "/api/auth/register/", data, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_invalid_username(self):

        data = self.registration_data()
        data["username"] = "invalid@user"

        response = self.client.post(
            "/api/auth/register/", data, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_weak_password(self):

        data = self.registration_data()
        data["password"] = "password"
        data["confirm_password"] = "password"

        response = self.client.post(
            "/api/auth/register/", data, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_password_mismatch(self):

        data = self.registration_data()
        data["confirm_password"] = "Different@123"

        response = self.client.post(
            "/api/auth/register/", data, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_prevent_privilege_escalation(self):

        data = self.registration_data()

        data.update({
            "is_owner": True,
            "is_staff": True,
            "is_superuser": True
        })

        response = self.client.post(
            "/api/auth/register/", data, format="json"
        )

        self.assertEqual(response.status_code, 201)

        user = User.objects.get(username="new_user")

        self.assertFalse(user.is_owner)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    # LOGIN TESTS

    def test_login_with_username(self):

        response = self.login(
            "test_user", "User@Secure123"
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    def test_login_with_email(self):

        response = self.login(
            "user@example.com", "User@Secure123"
        )

        self.assertEqual(response.status_code, 200)

    def test_incorrect_password(self):

        response = self.login(
            "test_user", "WrongPassword@123"
        )

        self.assertEqual(response.status_code, 401)

    def test_nonexistent_user(self):

        response = self.login(
            "unknown_user", "User@Secure123"
        )

        self.assertEqual(response.status_code, 401)

    def test_inactive_user_login(self):

        self.user.is_active = False
        self.user.save(update_fields=["is_active"])

        response = self.login(
            "test_user", "User@Secure123"
        )

        self.assertEqual(response.status_code, 401)

    def test_owner_identification(self):

        response = self.login(
            "test_owner", "Owner@Secure123"
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["user"]["is_owner"])

    def test_regular_user_identification(self):

        response = self.login(
            "test_user", "User@Secure123"
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["user"]["is_owner"])

    # JWT AUTHENTICATION TESTS

    def test_authenticated_profile(self):

        login_response = self.login(
            "test_user", "User@Secure123"
        )

        token = login_response.data["access"]

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {token}"
        )

        response = self.client.get("/api/auth/me/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["username"], "test_user"
        )
        self.assertNotIn("password", response.data)

    def test_unauthenticated_profile(self):

        response = self.client.get("/api/auth/me/")

        self.assertEqual(response.status_code, 401)

    def test_invalid_token(self):

        self.client.credentials(
            HTTP_AUTHORIZATION="Bearer invalid_token"
        )

        response = self.client.get("/api/auth/me/")

        self.assertEqual(response.status_code, 401)

    def test_refresh_access_token(self):

        login_response = self.login(
            "test_user", "User@Secure123"
        )

        response = self.client.post(
            "/api/auth/token/refresh/",
            {"refresh": login_response.data["refresh"]},
            format="json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)

class JWTSecurityTests(APITestCase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.addCleanup(cache.clear)

    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username="jwt_test_user",
            email="jwt@example.com",
            password="Secure@JWT123"
        )

    def get_tokens(self):
        response = self.client.post(
            "/api/auth/login/",
            {
                "username": "jwt_test_user",
                "password": "Secure@JWT123"
            },
            format="json"
        )

        self.assertEqual(response.status_code, 200)
        return response.data

    def refresh(self, token):
        return self.client.post(
            "/api/auth/token/refresh/",
            {"refresh": token},
            format="json"
        )

    def logout(self, token):
        return self.client.post(
            "/api/auth/logout/",
            {"refresh": token},
            format="json"
        )

    def test_refresh_token_rotation(self):
        tokens = self.get_tokens()
        response = self.refresh(tokens["refresh"])

        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertNotEqual(
            tokens["refresh"],
            response.data["refresh"]
        )

    def test_old_refresh_token_rejected(self):
        tokens = self.get_tokens()

        response = self.refresh(tokens["refresh"])
        self.assertEqual(response.status_code, 200)

        response = self.refresh(tokens["refresh"])
        self.assertEqual(response.status_code, 401)

    def test_rotated_refresh_token_works(self):
        tokens = self.get_tokens()

        response = self.refresh(tokens["refresh"])
        self.assertEqual(response.status_code, 200)

        response = self.refresh(response.data["refresh"])
        self.assertEqual(response.status_code, 200)

    def test_successful_logout(self):
        tokens = self.get_tokens()
        response = self.logout(tokens["refresh"])

        self.assertEqual(response.status_code, 200)

    def test_logged_out_refresh_token_rejected(self):
        tokens = self.get_tokens()

        response = self.logout(tokens["refresh"])
        self.assertEqual(response.status_code, 200)

        response = self.refresh(tokens["refresh"])
        self.assertEqual(response.status_code, 401)

    def test_logout_with_expired_access_token(self):
        from datetime import timedelta
        from rest_framework_simplejwt.tokens import AccessToken

        tokens = self.get_tokens()

        access = AccessToken(tokens["access"])
        access.set_exp(lifetime=timedelta(seconds=-60))

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {access}"
        )

        response = self.client.get("/api/auth/me/")
        self.assertEqual(response.status_code, 401)

        response = self.logout(tokens["refresh"])
        self.assertEqual(response.status_code, 200)

    def test_logout_invalid_refresh_token(self):
        response = self.logout("invalid_token")
        self.assertEqual(response.status_code, 400)

    def test_logout_missing_refresh_token(self):
        response = self.client.post(
            "/api/auth/logout/",
            {},
            format="json"
        )

        self.assertEqual(response.status_code, 400)

class ThrottlingTests(APITestCase):

    def setUp(self):
        super().setUp()
        cache.clear()
        self.addCleanup(cache.clear)

    def verify_rate_limit(self, endpoint, data, limit):

        for _ in range(limit):
            response = self.client.post(
                endpoint,
                data,
                format="json"
            )

            self.assertNotEqual(
                response.status_code,
                status.HTTP_429_TOO_MANY_REQUESTS
            )

        response = self.client.post(
            endpoint,
            data,
            format="json"
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_429_TOO_MANY_REQUESTS
        )

    def test_login_rate_limit(self):
        self.verify_rate_limit(
            "/api/auth/login/",
            {
                "username": "invalid_user",
                "password": "InvalidPassword123"
            },
            5
        )

    def test_registration_rate_limit(self):
        self.verify_rate_limit(
            "/api/auth/register/",
            {},
            5
        )

    def test_token_refresh_rate_limit(self):
        self.verify_rate_limit(
            "/api/auth/token/refresh/",
            {"refresh": "invalid-token"},
            30
        )

    def test_logout_rate_limit(self):
        self.verify_rate_limit(
            "/api/auth/logout/",
            {"refresh": "invalid-token"},
            30
        )

class GeneralAPIThrottlingTests(APITestCase):

    def setUp(self):
        super().setUp()
        cache.clear()
        self.addCleanup(cache.clear)

    def test_anonymous_rate_limit(self):
        from rest_framework.request import Request
        from rest_framework.test import APIRequestFactory
        from rest_framework.throttling import AnonRateThrottle
        from django.contrib.auth.models import AnonymousUser

        request = Request(
            APIRequestFactory().get("/")
        )
        request.user = AnonymousUser()

        for _ in range(60):
            self.assertTrue(
                AnonRateThrottle().allow_request(request, None)
            )

        self.assertFalse(
            AnonRateThrottle().allow_request(request, None)
        )

    def test_authenticated_rate_limit(self):
        user = User.objects.create_user(
            username="throttle_test_user",
            email="throttle@example.com",
            password="Throttle@123"
        )

        self.client.force_authenticate(user=user)

        for _ in range(300):
            response = self.client.get("/api/auth/me/")
            self.assertEqual(response.status_code, 200)

        response = self.client.get("/api/auth/me/")

        self.assertEqual(
            response.status_code,
            status.HTTP_429_TOO_MANY_REQUESTS
        )