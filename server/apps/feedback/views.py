from django.contrib.admin.views.decorators import staff_member_required
from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.db.models import Count
from django.shortcuts import render
from rest_framework import generics
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Player
from apps.accounts.services import ClaimConflictError, ClaimService, InvalidAnonIdError, submission_player
from apps.cloudsave.models import CloudSave
from apps.telemetry.services import guest_login_stats

from .models import FeedbackCategory, FeedbackTicket, TicketStatus
from .serializers import FeedbackSerializer


class FeedbackCreateAPIView(generics.CreateAPIView):
    queryset = FeedbackTicket.objects.all()
    serializer_class = FeedbackSerializer
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def perform_create(self, serializer):
        # 带游戏 JWT 提交时，把工单的设备匿名档绑到当前账号，
        # 管理看板就能显示真实用户名，而不是“匿名玩家”。
        user = self.request.user
        submission_player(serializer.validated_data["anon_id"], user)
        serializer.save()
        if not (user and user.is_authenticated):
            return
        anon_id = self.request.data.get("anon_id")
        if not anon_id:
            return
        try:
            ClaimService.claim(user, anon_id)
        except (ClaimConflictError, InvalidAnonIdError, IntegrityError):
            # 已被别的账号绑定/匿名档异常：不让反馈提交失败。
            pass


def _overview_data():
    """看板与 JWT 管理接口共用的一份统计。"""
    User = get_user_model()
    category_counts = dict(
        FeedbackTicket.objects.values_list("category").annotate(n=Count("id"))
    )
    categories = [
        {"value": value, "label": label, "count": category_counts.get(value, 0)}
        for value, label in FeedbackCategory.choices
    ]
    user_count = User.objects.count()
    # 未绑定账号的 Player 是历史游客设备：只有提交排行榜/反馈/遥测时才会留下记录。
    # 它们和账号一起构成“可识别玩家数”，避免只按账号数把游客漏掉。
    guest_player_count = Player.objects.filter(user__isnull=True).count()
    return {
        "user_count": user_count,
        "guest_player_count": guest_player_count,
        "known_player_total": user_count + guest_player_count,
        "cloud_save_count": CloudSave.objects.count(),
        "ticket_count": FeedbackTicket.objects.count(),
        "open_ticket_count": FeedbackTicket.objects.exclude(
            status=TicketStatus.CLOSED
        ).count(),
        **guest_login_stats(),
        "categories": categories,
        "latest_tickets": FeedbackTicket.objects.select_related(
            "player__user"
        ).order_by("-created_at")[:20],
    }


@staff_member_required(login_url="admin:login")
def dashboard(request):
    """简化维护看板：账号数量/详情 + 按分类筛选的 BUG 日志。"""
    data = _overview_data()
    category = request.GET.get("category", "")
    tickets = FeedbackTicket.objects.select_related("player__user").order_by(
        "-created_at"
    )
    if category in FeedbackCategory.values:
        tickets = tickets.filter(category=category)
    else:
        category = ""
    data["accounts"] = get_user_model().objects.order_by("date_joined")[:200]
    data["latest_tickets"] = tickets[:50]
    data["selected_category"] = category
    return render(request, "feedback/dashboard.html", data)


class AdminOverviewView(APIView):
    """游戏内管理面板：用游戏登录的 JWT 读取概览，不需要再登一次 Django Admin。"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not request.user.is_staff:
            raise PermissionDenied("需要管理员权限")
        data = _overview_data()
        data["latest_tickets"] = [
            {
                "id": str(ticket.id),
                "title": ticket.title,
                "category": ticket.category,
                "category_label": ticket.get_category_display(),
                "severity": ticket.severity,
                "severity_label": ticket.get_severity_display(),
                "status": ticket.status,
                "status_label": ticket.get_status_display(),
                "player_name": (
                    "游客"
                    if ticket.guest_submitted
                    else ticket.player.user.username
                    if ticket.player.user
                    else "匿名玩家"
                ),
                "created_at": ticket.created_at.isoformat(),
            }
            for ticket in data["latest_tickets"]
        ]
        return Response(data)
