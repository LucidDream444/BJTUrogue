import uuid
from django.contrib.auth import get_user_model

from rest_framework import status
from rest_framework.test import APITestCase

from .models import RunScore


def payload(
    *,
    anon_id=None,
    submission_id=None,
    mode="campaign",
    outcome="cleared",
    score=100,
    elapsed_ms=60_000,
    **overrides,
):
    data = {
        "anon_id": str(anon_id or uuid.uuid4()),
        "submission_id": str(submission_id or uuid.uuid4()),
        "run_id": "run-1",
        "mode": mode,
        "outcome": outcome,
        "character_id": "student",
        "difficulty": "normal",
        "depth": 3,
        "kills": 20,
        "cleared_rooms": 12,
        "elapsed_ms": elapsed_ms,
        "run_coins_earned": 80,
        "run_coins_spent": 10,
        "score": score,
        "client_version": "0.1.0",
    }
    data.update(overrides)
    return data


class RunScoreSubmitTest(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('score-user', password='score-password')
        self.client.force_authenticate(self.user)

    def submit(self, data):
        return self.client.post("/api/leaderboard/submit/", data, format="json")

    def test_submit_creates_score(self):
        resp = self.submit(payload())
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(RunScore.objects.count(), 1)
        row = RunScore.objects.get()
        self.assertEqual(row.score, 100)
        self.assertEqual(row.mode, "campaign")

    def test_submission_id_is_idempotent(self):
        data = payload()
        first = self.submit(data)
        second = self.submit(data)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(RunScore.objects.count(), 1)

    def test_rejects_negative_values(self):
        resp = self.submit(payload(score=-1))
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)


class LeaderboardListTest(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('reader', password='reader-password')
        self.client.force_authenticate(self.user)
        anon = uuid.uuid4()
        self.client.post(
            "/api/leaderboard/submit/",
            payload(anon_id=anon, mode="bossrush", elapsed_ms=90_000, score=0),
            format="json",
        )
        self.client.post(
            "/api/leaderboard/submit/",
            payload(anon_id=anon, mode="bossrush", elapsed_ms=30_000, score=0),
            format="json",
        )
        self.client.post(
            "/api/leaderboard/submit/",
            payload(anon_id=anon, mode="campaign", score=500, elapsed_ms=60_000),
            format="json",
        )
        self.client.post(
            "/api/leaderboard/submit/",
            payload(anon_id=anon, mode="campaign", score=900, elapsed_ms=60_000),
            format="json",
        )
        self.client.post(
            "/api/leaderboard/submit/",
            payload(anon_id=anon, mode="campaign", score=9999, outcome="dead"),
            format="json",
        )

    def test_bossrush_sorted_by_time(self):
        rows = self.client.get("/api/leaderboard/?mode=bossrush").data
        self.assertEqual([r["elapsed_ms"] for r in rows], [30_000, 90_000])
        self.assertEqual([r["rank"] for r in rows], [1, 2])

    def test_campaign_sorted_by_score_and_hides_dead(self):
        rows = self.client.get("/api/leaderboard/?mode=campaign").data
        self.assertEqual([r["score"] for r in rows], [900, 500])
        self.assertEqual([r["rank"] for r in rows], [1, 2])

    def test_can_include_all_outcomes(self):
        rows = self.client.get("/api/leaderboard/?mode=campaign&outcome=all").data
        self.assertEqual([r["score"] for r in rows], [9999, 900, 500])
