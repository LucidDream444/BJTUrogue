import hashlib
import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import AdminLoginToken, Player
from .services import ClaimConflictError, ClaimService, InvalidAnonIdError, PlayerService

User = get_user_model()

ANON = "7c9e6679-7425-40de-944b-e07fc1f90ae7"


class PlayerServiceTest(APITestCase):
    def test_get_or_create_is_idempotent(self):
        p1 = PlayerService.get_or_create(ANON)
        p2 = PlayerService.get_or_create(ANON)
        self.assertEqual(p1.id, p2.id)
        self.assertEqual(Player.objects.count(), 1)

    def test_invalid_anon_id_raises(self):
        with self.assertRaises(InvalidAnonIdError):
            PlayerService.get_or_create("not-a-uuid")


class ClaimServiceTest(APITestCase):
    def setUp(self):
        self.user_a = User.objects.create_user("a", password="irrelevant1")
        self.user_b = User.objects.create_user("b", password="irrelevant1")

    def test_claim_creates_then_idempotent(self):
        p = ClaimService.claim(self.user_a, ANON)
        self.assertEqual(p.user_id, self.user_a.id)
        p2 = ClaimService.claim(self.user_a, ANON)
        self.assertEqual(p.id, p2.id)

    def test_claim_conflict(self):
        ClaimService.claim(self.user_a, ANON)
        with self.assertRaises(ClaimConflictError):
            ClaimService.claim(self.user_b, ANON)

    def test_same_user_can_claim_multiple_anon_ids(self):
        other = "11111111-1111-4111-8111-111111111111"
        p1 = ClaimService.claim(self.user_a, ANON)
        p2 = ClaimService.claim(self.user_a, other)
        self.assertEqual(p1.user_id, self.user_a.id)
        self.assertEqual(p2.user_id, self.user_a.id)


class AuthAPITest(APITestCase):
    def test_register_then_obtain_token(self):
        resp = self.client.post(
            "/api/auth/register/", {"username": "u1", "password": "supersecret123"}
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        resp = self.client.post(
            "/api/auth/token/", {"username": "u1", "password": "supersecret123"}
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", resp.data)

    def test_token_login_updates_last_login(self):
        User.objects.create_user("u2", password="supersecret123")
        self.assertIsNone(User.objects.get(username="u2").last_login)
        resp = self.client.post(
            "/api/auth/token/", {"username": "u2", "password": "supersecret123"}
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(User.objects.get(username="u2").last_login)

    def test_claim_endpoint(self):
        User.objects.create_user("u1", password="supersecret123")
        token = self.client.post(
            "/api/auth/token/", {"username": "u1", "password": "supersecret123"}
        ).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        resp = self.client.post("/api/auth/claim/", {"anon_id": ANON})
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data["claimed"])

    def test_claim_requires_auth(self):
        resp = self.client.post("/api/auth/claim/", {"anon_id": ANON})
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)


class AdminSessionAPITest(APITestCase):
    def login(self, username, password):
        token = self.client.post(
            "/api/auth/token/", {"username": username, "password": password}
        ).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def issue_link(self, username="403", password="temp123456"):
        self.login(username, password)
        resp = self.client.post("/api/auth/admin-session/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        return resp

    @staticmethod
    def make_token(user, *, expired=False, used=False):
        raw = secrets.token_urlsafe(32)
        now = timezone.now()
        AdminLoginToken.objects.create(
            user=user,
            token_hash=hashlib.sha256(raw.encode()).hexdigest(),
            expires_at=now - timedelta(seconds=1) if expired else now + timedelta(minutes=2),
            used_at=now if used else None,
        )
        return raw

    def test_staff_jwt_returns_one_time_admin_link(self):
        User.objects.create_user(
            "403", password="temp123456", is_staff=True, is_superuser=True
        )
        resp = self.issue_link()
        self.assertRegex(resp.data["url"], r"^/admin/enter/[A-Za-z0-9_-]{20,}/$")
        self.assertIn("sessionid", resp.cookies)

    def test_one_time_link_opens_custom_dashboard_once(self):
        User.objects.create_user(
            "403", password="temp123456", is_staff=True, is_superuser=True
        )
        url = self.issue_link().data["url"]
        self.client.logout()

        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_302_FOUND)
        self.assertEqual(resp.url, "/admin/dashboard/")
        self.assertIn("_auth_user_id", self.client.session)
        self.assertEqual(self.client.get("/admin/dashboard/").status_code, 200)

        # 同一个链接第二次打开必须失效，不能变成长期后门。
        self.client.logout()
        self.assertEqual(
            self.client.get(url).status_code, status.HTTP_403_FORBIDDEN
        )

    def test_expired_admin_link_forbidden(self):
        staff = User.objects.create_user(
            "403", password="temp123456", is_staff=True
        )
        raw = self.make_token(staff, expired=True)
        resp = self.client.get(f"/admin/enter/{raw}/")
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_used_admin_link_forbidden(self):
        staff = User.objects.create_user(
            "403", password="temp123456", is_staff=True
        )
        raw = self.make_token(staff, used=True)
        resp = self.client.get(f"/admin/enter/{raw}/")
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_non_staff_admin_link_forbidden(self):
        normal = User.objects.create_user("normal", password="normal12345")
        raw = self.make_token(normal)
        resp = self.client.get(f"/admin/enter/{raw}/")
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_non_staff_forbidden(self):
        User.objects.create_user("normal", password="normal12345")
        self.login("normal", "normal12345")
        resp = self.client.post("/api/auth/admin-session/")
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_unauthorized(self):
        resp = self.client.post("/api/auth/admin-session/")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_to_game_clears_session_and_redirects(self):
        staff = User.objects.create_user(
            "403b", password="temp123456", is_staff=True
        )
        self.client.force_login(staff)
        resp = self.client.get("/admin/logout-to-game/")
        self.assertEqual(resp.status_code, status.HTTP_302_FOUND)
        self.assertEqual(resp.url, "/?logout=1")
        self.assertNotIn("_auth_user_id", self.client.session)
