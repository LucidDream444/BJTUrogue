from django.contrib.admin.views.decorators import staff_member_required
from django.contrib.auth import get_user_model
from django.db.models import Count
from django.shortcuts import render
from rest_framework import generics
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny

from apps.cloudsave.models import CloudSave

from .models import FeedbackCategory, FeedbackTicket, TicketStatus
from .serializers import FeedbackSerializer


class FeedbackCreateAPIView(generics.CreateAPIView):
    queryset = FeedbackTicket.objects.all()
    serializer_class = FeedbackSerializer
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser, JSONParser]


@staff_member_required(login_url="/admin/login/")
def dashboard(request):
    """维护看板：账号数、云存档数、按分类统计的 BUG 工单和最新工单。"""
    User = get_user_model()
    category_counts = dict(
        FeedbackTicket.objects.values_list("category").annotate(n=Count("id"))
    )
    categories = [
        {"value": value, "label": label, "count": category_counts.get(value, 0)}
        for value, label in FeedbackCategory.choices
    ]
    context = {
        "user_count": User.objects.count(),
        "cloud_save_count": CloudSave.objects.count(),
        "ticket_count": FeedbackTicket.objects.count(),
        "open_ticket_count": FeedbackTicket.objects.exclude(
            status=TicketStatus.CLOSED
        ).count(),
        "categories": categories,
        "latest_tickets": FeedbackTicket.objects.select_related(
            "player__user"
        ).order_by("-created_at")[:20],
    }
    return render(request, "feedback/dashboard.html", context)
