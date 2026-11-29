"""排行榜：保存每局结束后的成绩。

服务端**只存客户端算好的分数**，不重算游戏数值（红线：服务端不存游戏平衡数值）。
BOSSRUSH 按 `elapsed_ms` 升序排名，剧情模式按 `score` 降序排名。
"""
import uuid

from django.db import models


class RunMode(models.TextChoices):
    CAMPAIGN = "campaign", "剧情模式"
    BOSSRUSH = "bossrush", "BOSSRUSH"


class RunOutcome(models.TextChoices):
    CLEARED = "cleared", "通关"
    DEAD = "dead", "失败"
    QUIT = "quit", "退出"


class RunScore(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    submission_id = models.UUIDField("提交 ID", unique=True)
    player = models.ForeignKey(
        "accounts.Player",
        verbose_name="玩家",
        on_delete=models.CASCADE,
        related_name="run_scores",
    )
    run_id = models.CharField("客户端局 ID", max_length=64, blank=True, default="")
    mode = models.CharField(
        "模式", max_length=16, choices=RunMode.choices, db_index=True
    )
    outcome = models.CharField(
        "结果", max_length=16, choices=RunOutcome.choices, db_index=True
    )
    character_id = models.CharField("角色", max_length=32, blank=True, default="")
    difficulty = models.CharField("难度", max_length=16, blank=True, default="")
    depth = models.PositiveIntegerField("层数", default=0)
    kills = models.PositiveIntegerField("击杀", default=0)
    cleared_rooms = models.PositiveIntegerField("清房数", default=0)
    elapsed_ms = models.PositiveBigIntegerField("耗时毫秒", default=0)
    run_coins_earned = models.PositiveIntegerField("局内金币", default=0)
    run_coins_spent = models.PositiveIntegerField("局内花费", default=0)
    score = models.PositiveBigIntegerField("得分", default=0)
    client_version = models.CharField("客户端版本", max_length=32, blank=True, default="")
    created_at = models.DateTimeField("提交时间", auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "排行榜成绩"
        verbose_name_plural = "排行榜成绩"
        ordering = ["-score", "created_at"]
        indexes = [
            models.Index(fields=["mode", "outcome", "score"]),
            models.Index(fields=["mode", "outcome", "elapsed_ms"]),
            models.Index(fields=["player", "score"]),
        ]

    def __str__(self):
        return f"{self.get_mode_display()} · {self.player_id} · {self.score}"
