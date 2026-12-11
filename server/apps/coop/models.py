"""联机房间：房主权威的 2 人合作中继。

服务端只负责「发牌 + 配对 + 转发」，不跑任何战斗模拟、不解释游戏状态
（红线 1/2：游戏核心不 await 网络、服务端不存游戏平衡数值）。

一个房间 = 一个 6 位房码。房主先 `POST /api/coop/rooms/` 建房拿码，
访客凭码 `POST /api/coop/rooms/<code>/join/` 加入；随后双方连
`/ws/coop/<code>/`，由 Channels 消费者把它们配对并互相转发消息。
"""
from django.db import models
from django.utils import timezone


class CoopRoom(models.Model):
    """一个 2 人联机房间。房主 / 访客的在线状态在内存中继里，这里只存生命周期。"""

    code = models.CharField("房间码", max_length=8, primary_key=True)
    created_at = models.DateTimeField("创建时间", auto_now_add=True)
    guest_joined_at = models.DateTimeField("访客加入时间", null=True, blank=True)

    class Meta:
        verbose_name = "联机房间"
        verbose_name_plural = "联机房间"

    @property
    def has_guest(self) -> bool:
        return self.guest_joined_at is not None

    def mark_guest_joined(self) -> None:
        if self.guest_joined_at is None:
            self.guest_joined_at = timezone.now()
            self.save(update_fields=["guest_joined_at"])

    def __str__(self) -> str:
        return self.code
