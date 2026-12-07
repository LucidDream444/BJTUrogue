import json
import tempfile
from pathlib import Path
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APITestCase


def manifest():
    release = {'latest_client_version': '0.2.0', 'min_supported_client_version': '0.2.0',
               'release_url': 'https://github.com/LucidDream444/BJTUrogue/releases/tag/v0.2.0',
               'asset_url': 'https://github.com/LucidDream444/BJTUrogue/releases/download/v0.2.0/game.zip',
               'sha256': 'a' * 64}
    return {'schema_version': 1, 'server_version': '1.1.0', 'supported_api_versions': ['1'], 'platforms': {'windows-x64': release, 'android': release}}


class ClientReleaseTests(APITestCase):
    def test_discovery_and_enforcement_keep_offline_reads_available(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'manifest.json'; file.write_text(json.dumps(manifest()))
            with override_settings(CLIENT_RELEASE_MANIFEST=str(file), CLIENT_ENFORCE_VERSIONS=True):
                response = self.client.get('/api/release/client/')
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()['platforms']['android']['latest_client_version'], '0.2.0')
                response = self.client.put('/api/profile/save/', {}, format='json', HTTP_X_CLIENT_PLATFORM='windows-x64', HTTP_X_CLIENT_VERSION='0.1.0', HTTP_X_API_VERSION='1')
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response.json()['code'], 'client_update_required')
                self.assertEqual(self.client.get('/api/leaderboard/').status_code, 200)
                response = self.client.put('/api/profile/save/', {}, format='json', HTTP_X_CLIENT_PLATFORM='windows-x64', HTTP_X_CLIENT_VERSION='0.2.0', HTTP_X_API_VERSION='1')
                self.assertEqual(response.status_code, 401)

    def test_cors_accepts_actual_native_origins_only(self):
        response = self.client.options('/api/auth/me/', HTTP_ORIGIN='bjtu://game')
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response['Access-Control-Allow-Origin'], 'bjtu://game')
        self.assertEqual(self.client.options('/api/auth/me/', HTTP_ORIGIN='https://evil.example').status_code, 403)

    def test_rate_and_size_limits_do_not_write(self):
        cache.clear()
        with override_settings(CLIENT_RATE_LIMITS={'login': 1}):
            first = self.client.post('/api/auth/token/', {}, format='json')
            self.assertEqual(first.status_code, 400)
            self.assertEqual(self.client.post('/api/auth/token/', {}, format='json').status_code, 429)
        with override_settings(DATA_UPLOAD_MAX_MEMORY_SIZE=1):
            self.assertEqual(self.client.post('/api/auth/register/', {'username': 'bad'}, format='json').status_code, 413)
