"""ASGI 入口：HTTP 走 Django，WebSocket 走 Channels 路由。

联机中继在 `apps.coop.routing`。部署时用 daphne / uvicorn 跑本模块
（`daphne config.asgi:application`），而不是 `runserver` 的纯 WSGI 路径。

⚠️ 顺序有讲究：`get_asgi_application()` 必须在 import 任何含 model 的
应用模块（这里 `apps.coop.routing`）**之前**调用 —— 否则 Django app 注册表
还没就绪，`CoopRoom` 的模型定义会抛 `AppRegistryNotReady`。
"""
import os

from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

django_asgi_app = get_asgi_application()

# 必须在上面 get_asgi_application() 之后 import（routing → consumers → models）
from apps.coop.routing import websocket_urlpatterns  # noqa: E402

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": URLRouter(websocket_urlpatterns),
    }
)
