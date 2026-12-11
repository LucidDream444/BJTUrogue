from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import Player

from .models import FeedbackTicket, TicketStatus
from .services import FeedbackService, InvalidTransitionError, TicketWorkflowService

ANON = "7c9e6679-7425-40de-944b-e07fc1f90ae7"


class FeedbackSubmitTest(APITestCase):
    def test_submit_creates_ticket_and_player(self):
        resp = self.client.post(
            "/api/feedback/",
            {
                "anon_id": ANON,
                "category": "crash",
                "title": "第三关 Boss 死亡后黑屏",
                "description": "击败后黑屏",
                "repro_steps": "进第三关->击败Boss->黑屏",
                "client_version": "0.3.1",
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Player.objects.count(), 1)
        ticket = FeedbackTicket.objects.get()
        self.assertEqual(ticket.status, TicketStatus.SUBMITTED)
        self.assertEqual(str(ticket.player.anon_id), ANON)
        self.assertTrue(ticket.guest_submitted)

    def test_missing_anon_id_rejected(self):
        resp = self.client.post(
            "/api/feedback/",
            {"category": "crash", "title": "t", "description": "d", "client_version": "0.3.1"},
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_authenticated_submission_links_user(self):
        user = get_user_model().objects.create_user(
            "bugreporter", password="temp123456"
        )
        self.client.force_authenticate(user)
        resp = self.client.post(
            "/api/feedback/",
            {
                "anon_id": ANON,
                "category": "crash",
                "title": "登录后的反馈",
                "description": "d",
                "client_version": "0.3.1",
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        ticket = FeedbackTicket.objects.get()
        self.assertEqual(ticket.player.user_id, user.id)
        self.assertFalse(ticket.guest_submitted)


class WorkflowTest(APITestCase):
    def setUp(self):
        self.ticket = FeedbackService.create_ticket(
            ANON,
            category="crash",
            severity="high",
            title="t",
            description="d",
            client_version="0.3.1",
        )

    def test_happy_path(self):
        t = self.ticket
        TicketWorkflowService.classify(t)
        self.assertEqual(t.status, TicketStatus.CLASSIFIED)
        TicketWorkflowService.start_processing(t)
        TicketWorkflowService.verify(t)
        TicketWorkflowService.close(t)
        self.assertEqual(t.status, TicketStatus.CLOSED)
        self.assertIsNotNone(t.closed_at)

    def test_verify_can_fall_back_to_processing(self):
        t = self.ticket
        TicketWorkflowService.classify(t)
        TicketWorkflowService.start_processing(t)
        TicketWorkflowService.verify(t)
        TicketWorkflowService.start_processing(t)  # 验证不通过退回
        self.assertEqual(t.status, TicketStatus.PROCESSING)

    def test_invalid_transition_rejected(self):
        with self.assertRaises(InvalidTransitionError):
            TicketWorkflowService.close(self.ticket)  # submitted 不能直接 close


class AdminOverviewTest(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.staff = User.objects.create_user(
            "403", password="temp123456", is_staff=True
        )
        self.normal = User.objects.create_user("normal", password="normal12345")
        FeedbackService.create_ticket(
            ANON,
            category="crash",
            severity="high",
            title="管理员能看到我",
            description="d",
            client_version="0.3.1",
            guest_submitted=True,
        )

    def test_staff_can_read_overview(self):
        self.client.force_authenticate(self.staff)
        resp = self.client.get("/api/admin/overview/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["ticket_count"], 1)
        self.assertGreaterEqual(resp.data["user_count"], 2)
        self.assertEqual(resp.data["guest_player_count"], 1)
        self.assertEqual(
            resp.data["known_player_total"],
            resp.data["user_count"] + resp.data["guest_player_count"],
        )
        self.assertEqual(resp.data["guest_login_clicks"], 0)
        self.assertEqual(resp.data["guest_login_devices"], 0)
        crash = next(c for c in resp.data["categories"] if c["value"] == "crash")
        self.assertEqual(crash["count"], 1)
        self.assertEqual(resp.data["latest_tickets"][0]["title"], "管理员能看到我")
        self.assertEqual(resp.data["latest_tickets"][0]["player_name"], "游客")
        self.assertNotIn("anon_id", resp.data["latest_tickets"][0])

    def test_non_staff_forbidden(self):
        self.client.force_authenticate(self.normal)
        resp = self.client.get("/api/admin/overview/")
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_unauthorized(self):
        self.client.force_authenticate(None)
        resp = self.client.get("/api/admin/overview/")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
