"""模块 B：匿名身份与账号体系。

`Player` 是服务端一切玩家侧数据的归属根：S1—S3 阶段 `user` 为空（纯匿名），
S4 绑定账号后填上，历史反馈 / 遥测通过外键自动继承，无需迁移。

`user` 用 **ForeignKey** 而不是 OneToOne：同一账号可能在 IP/域名、不同浏览器
各有一个 `anon_id`，每个都要能绑到账号，否则第二个来源的反馈/排行榜会一直匿名。
"""
import uuid

from django.conf import settings
from django.db import models


class AdminLoginToken(models.Model):
    """一次性管理员登录令牌。

    原生客户端在系统浏览器里打开看板时，浏览器里没有游戏网络栈建立的那份
    Django session；直接访问 `/admin/dashboard/` 会被重定向到 Django 登录页。
    所以由游戏 JWT 换一个短命、单次使用的链接，浏览器打开后建立 session。
    库中只保存哈希，不保存明文令牌。
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="账号",
        on_delete=models.CASCADE,
        related_name="admin_login_tokens",
    )
    token_hash = models.CharField("令牌哈希", max_length=64, unique=True)
    created_at = models.DateTimeField("创建时间", auto_now_add=True)
    expires_at = models.DateTimeField("过期时间")
    used_at = models.DateTimeField("使用时间", null=True, blank=True)

    class Meta:
        verbose_name = "管理员登录令牌"
        verbose_name_plural = "管理员登录令牌"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.user} @ {self.created_at:%Y-%m-%d %H:%M:%S}"


class Player(models.Model):
    anon_id = models.UUIDField(
        "匿名ID", unique=True, db_index=True, default=uuid.uuid4, editable=False
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="绑定账号",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="players",
    )
    created_at = models.DateTimeField("创建时间", auto_now_add=True)
    last_seen_at = models.DateTimeField("最近活跃", null=True, blank=True)
    client_version = models.CharField("客户端版本", max_length=32, blank=True)

    class Meta:
        verbose_name = "匿名档案"
        verbose_name_plural = "匿名档案"
        ordering = ["-created_at"]

    def __str__(self):
        return str(self.anon_id)

    def is_claimed(self) -> bool:
        return self.user_id is not None
