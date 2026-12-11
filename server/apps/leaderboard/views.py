from rest_framework import generics, status
from rest_framework.permissions import AllowAny
from rest_framework.permissions import IsAuthenticated
from django.db import transaction, IntegrityError
from django.conf import settings
from apps.accounts.services import ClaimService, ClaimConflictError
from apps.accounts.services import submission_player
from rest_framework.response import Response

from .models import RunMode, RunOutcome, RunScore
from .serializers import RunScoreReadSerializer, RunScoreSubmitSerializer


class RunScoreCreateView(generics.CreateAPIView):
    """提交一局成绩。`submission_id` 幂等：重试不会重复计分。"""

    def get_permissions(self):
        return [IsAuthenticated()] if settings.CLIENT_AUTHENTICATED_SCORES else [AllowAny()]

    def create(self, request, *args, **kwargs):
        ser = RunScoreSubmitSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = dict(ser.validated_data)
        anon_id = data.pop("anon_id")
        try:
            player = ClaimService.claim(request.user, anon_id) if request.user.is_authenticated else submission_player(anon_id, request.user)
        except ClaimConflictError:
            return Response({"detail": "设备身份归属冲突"}, status=403)
        existing = RunScore.objects.filter(submission_id=data["submission_id"]).select_related("player__user").first()
        if existing:
            return self.existing_result(existing, player, data)
        try:
            with transaction.atomic():
                score = RunScore.objects.create(player=player, **data)
        except IntegrityError:
            existing = RunScore.objects.select_related("player__user").get(submission_id=data["submission_id"])
            return self.existing_result(existing, player, data)
        return Response(
            RunScoreReadSerializer(score).data, status=status.HTTP_201_CREATED
        )

    def existing_result(self, existing, player, data):
        same_owner = (existing.player.user_id == player.user_id) if player.user_id else existing.player_id == player.pk
        same_body = all(getattr(existing, key) == value for key, value in data.items())
        if not same_owner or not same_body:
            return Response({"detail": "submission_id 已被其他账号或不同成绩使用", "code": "submission_conflict"}, status=409)
        return Response(RunScoreReadSerializer(existing).data, status=200)


class LeaderboardListView(generics.ListAPIView):
    """排行榜列表。

    - `bossrush`：按通关耗时升序（时间越短越靠前）
    - `campaign`：按客户端算好的得分降序
    - 默认只显示 `cleared`，防止“打一半退出”刷榜；可传 `outcome=all` 查看全部。
    """

    permission_classes = [AllowAny]
    serializer_class = RunScoreReadSerializer

    def list(self, request, *args, **kwargs):
        mode = request.query_params.get("mode", RunMode.CAMPAIGN)
        if mode not in RunMode.values:
            mode = RunMode.CAMPAIGN
        outcome = request.query_params.get("outcome", RunOutcome.CLEARED)
        try:
            limit = int(request.query_params.get("limit", 50))
        except (TypeError, ValueError):
            limit = 50
        limit = max(1, min(limit, 100))

        qs = RunScore.objects.select_related("player__user").filter(mode=mode)
        if outcome != "all":
            if outcome not in RunOutcome.values:
                outcome = RunOutcome.CLEARED
            qs = qs.filter(outcome=outcome)
        if mode == RunMode.BOSSRUSH:
            qs = qs.order_by("elapsed_ms", "created_at")
        else:
            qs = qs.order_by("-score", "created_at")
        rows = list(qs[:limit])
        ranks = {row.pk: index + 1 for index, row in enumerate(rows)}
        return Response(
            RunScoreReadSerializer(rows, many=True, context={"ranks": ranks}).data
        )
