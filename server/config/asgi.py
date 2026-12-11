"""ASGI 入口：HTTP 走 Django，WebSocket 走 Channels 路由。

联机中继在 `apps/coop.routing`。部署时用 daphne / uvicorn 跑本模块
（`daphne config.asgi:application`），而不是 `runserver` 的纯 WSGI 路径。
"""
import os

from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application

from apps.coop.routing import websocket_urlpatterns

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

django_asgi_app = get_asgi_application()

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": URLRouter(websocket_urlpatterns),
    }
)
