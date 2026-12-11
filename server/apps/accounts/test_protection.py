import uuid
from copy import deepcopy
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from apps.accounts.models import Player
from apps.cloudsave.models import CloudSave
from apps.cloudsave.tests import profile
from apps.leaderboard.models import RunScore
from apps.leaderboard.tests import payload


class DataProtectionTests(APITestCase):
    def setUp(self):
        self.alice = get_user_model().objects.create_user('Alice', password='alice-password')
        self.bob = get_user_model().objects.create_user('Bob', password='bob-password')
        self.client.force_authenticate(self.alice)

    def test_privilege_fields_do_not_create_user(self):
        before = get_user_model().objects.count()
        response = self.client.post('/api/auth/register/', {'username': 'attacker', 'password': 'test-password', 'is_staff': True}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(get_user_model().objects.count(), before)

    def test_authenticated_scores_and_idempotency_are_owner_and_content_bound(self):
        data = payload()
        self.assertEqual(self.client.post('/api/leaderboard/submit/', data, format='json').status_code, 201)
        self.assertEqual(self.client.post('/api/leaderboard/submit/', data, format='json').status_code, 200)
        changed = {**data, 'score': data['score'] + 1}
        self.assertEqual(self.client.post('/api/leaderboard/submit/', changed, format='json').status_code, 409)
        self.client.force_authenticate(self.bob)
        stolen = {**data, 'anon_id': str(uuid.uuid4())}
        self.assertEqual(self.client.post('/api/leaderboard/submit/', stolen, format='json').status_code, 409)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post('/api/leaderboard/submit/', payload(), format='json').status_code, 401)
        self.assertEqual(RunScore.objects.count(), 1)
        self.assertEqual(self.client.get('/api/leaderboard/').status_code, 200)

    def test_invalid_profile_writes_leave_original_untouched(self):
        original = profile()
        self.client.put('/api/profile/save/', {'base_revision': 0, 'profile': original}, format='json')
        before = deepcopy(CloudSave.objects.get().payload)
        for field, invalid in [('schemaVersion', True), ('schemaVersion', 99), ('revision', 1.5), ('currency', {'coins': '100'}), ('currency', {'coins': True})]:
            data = {**profile(2), field: invalid}
            response = self.client.put('/api/profile/save/', {'base_revision': 1, 'profile': data}, format='json')
            self.assertEqual(response.status_code, 400, response.data)
            self.assertEqual(CloudSave.objects.get().payload, before)

    def test_revision_must_advance_and_success_updates_timestamp(self):
        self.client.put('/api/profile/save/', {'base_revision': 0, 'profile': profile()}, format='json')
        previous = CloudSave.objects.get().updated_at
        response = self.client.put('/api/profile/save/', {'base_revision': 1, 'profile': profile()}, format='json')
        self.assertEqual(response.status_code, 409)
        response = self.client.put('/api/profile/save/', {'base_revision': 1, 'profile': profile(2)}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertGreater(CloudSave.objects.get().updated_at, previous)

    def test_other_account_cloud_and_management_are_isolated(self):
        CloudSave.objects.create(user=self.bob, payload=profile(), revision=1, schema_version=1)
        self.assertEqual(self.client.get('/api/profile/save/').status_code, 404)
        self.assertEqual(self.client.get('/api/admin/overview/').status_code, 403)
        self.assertEqual(self.client.post('/api/auth/admin-session/').status_code, 403)
        self.assertEqual(self.client.get('/admin/dashboard/').status_code, 302)

    def test_telemetry_cannot_attribute_to_another_account(self):
        anon = uuid.uuid4()
        Player.objects.create(anon_id=anon, user=self.bob)
        response = self.client.post('/api/telemetry/events/', {'anon_id': str(anon), 'client_version': '0.2.0', 'events': []}, format='json')
        self.assertEqual(response.status_code, 403)

    def test_non_integer_score_is_rejected_without_write(self):
        for value in [True, '123', 1.2, 2 ** 54]:
            response = self.client.post('/api/leaderboard/submit/', payload(score=value), format='json')
            self.assertEqual(response.status_code, 400)
        self.assertEqual(RunScore.objects.count(), 0)
