"""游客登录统计：按客户端上报的 `guest_login_click` 事件计数。"""
from .models import GUEST_LOGIN_EVENT, TelemetryEvent


def guest_login_stats() -> dict[str, int]:
    """开服以来（本统计上线后）游客按钮点击次数与独立设备数。

    历史点击无法回填：游客按钮本身不产生网络请求，只有这次改动之后
    客户端才会上报事件。`guest_login_devices` 按 `Player.anon_id` 去重，
    同一个设备重复点击只算一次；未绑定账号的匿名档也算一台设备。
    """
    events = TelemetryEvent.objects.filter(event_name=GUEST_LOGIN_EVENT)
    return {
        "guest_login_clicks": events.count(),
        "guest_login_devices": events.exclude(player__isnull=True)
        .values("player__anon_id")
        .distinct()
        .count(),
    }
