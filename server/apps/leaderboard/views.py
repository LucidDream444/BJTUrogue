from rest_framework import generics, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.accounts.services import PlayerService

from .models import RunMode, RunOutcome, RunScore
from .serializers import RunScoreReadSerializer, RunScoreSubmitSerializer


class RunScoreCreateView(generics.CreateAPIView):
    """提交一局成绩。`submission_id` 幂等：重试不会重复计分。"""

    permission_classes = [AllowAny]

    def create(self, request, *args, **kwargs):
        ser = RunScoreSubmitSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = dict(ser.validated_data)
        anon_id = data.pop("anon_id")
        player = PlayerService.get_or_create(anon_id)
        existing = RunScore.objects.filter(
            submission_id=data["submission_id"]
        ).select_related("player__user").first()
        if existing:
            return Response(
                RunScoreReadSerializer(existing).data, status=status.HTTP_200_OK
            )
        score = RunScore.objects.create(player=player, **data)
        return Response(
            RunScoreReadSerializer(score).data, status=status.HTTP_201_CREATED
        )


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
