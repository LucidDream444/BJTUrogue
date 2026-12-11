from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import Player
from apps.accounts.services import PlayerService

from .models import GUEST_LOGIN_EVENT, TelemetryEvent
from .services import guest_login_stats

ANON = "7c9e6679-7425-40de-944b-e07fc1f90ae7"


class TelemetryIngestTest(APITestCase):
    def test_ingest_batch(self):
        resp = self.client.post(
            "/api/telemetry/events/",
            {
                "anon_id": ANON,
                "client_version": "0.3.1",
                "events": [
                    {
                        "name": "run_started",
                        "client_ts": "2026-10-15T12:00:00Z",
                        "payload": {"seed": 1, "characterId": "student", "difficulty": "normal"},
                    },
                    {
                        "name": "run_ended",
                        "client_ts": "2026-10-15T12:08:30Z",
                        "payload": {"result": "dead", "depth": 2, "kills": 41},
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_202_ACCEPTED)
        self.assertEqual(TelemetryEvent.objects.count(), 2)
        self.assertEqual(Player.objects.count(), 1)

    def test_invalid_payload_rejected(self):
        resp = self.client.post(
            "/api/telemetry/events/",
            {"anon_id": "bad", "client_version": "x", "events": []},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


class GuestLoginStatsTest(APITestCase):
    def test_same_device_clicks_twice_counts_two_clicks_one_device(self):
        player = PlayerService.get_or_create(ANON)
        for ts in ("2026-12-03T10:00:00Z", "2026-12-03T10:01:00Z"):
            TelemetryEvent.objects.create(
                player=player,
                event_name=GUEST_LOGIN_EVENT,
                client_version="0.3.1",
                client_ts=ts,
            )
        stats = guest_login_stats()
        self.assertEqual(stats["guest_login_clicks"], 2)
        self.assertEqual(stats["guest_login_devices"], 1)

    def test_guest_click_endpoint_creates_event(self):
        resp = self.client.post(
            "/api/telemetry/events/",
            {
                "anon_id": ANON,
                "client_version": "0.3.1",
                "events": [
                    {
                        "name": GUEST_LOGIN_EVENT,
                        "client_ts": "2026-12-03T10:00:00Z",
                        "payload": {"source": "local_button"},
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_202_ACCEPTED)
        self.assertEqual(TelemetryEvent.objects.filter(event_name=GUEST_LOGIN_EVENT).count(), 1)
