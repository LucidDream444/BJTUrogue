from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase


class CurrentIdentityTests(APITestCase):
    def test_anonymous_identity_is_rejected(self):
        response = self.client.get("/api/auth/me/")
        self.assertEqual(response.status_code, 401)

    def test_identity_uses_authenticated_user_and_does_not_mutate_accounts(self):
        users = get_user_model()
        alice = users.objects.create_user("Alice", password="test-password")
        bob = users.objects.create_user("Bob", password="other-password")
        before = list(users.objects.order_by("id").values())
        self.client.force_authenticate(alice)
        response = self.client.get(f"/api/auth/me/?user_id={bob.pk}&username=Bob")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"id": str(alice.pk), "username": "Alice", "is_staff": False})
        self.assertEqual(list(users.objects.order_by("id").values()), before)

    def test_staff_identity_is_derived_from_authenticated_account(self):
        staff = get_user_model().objects.create_user('maintainer', password='test-password', is_staff=True)
        self.client.force_authenticate(staff)
        response = self.client.get('/api/auth/me/?is_staff=false')
        self.assertTrue(response.data['is_staff'])
