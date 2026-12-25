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


class MountPathMiddleware:
    """还原 HTTPS `/rogue/` 反代下的 SCRIPT_NAME。

    Apache 用 `ProxyPass /rogue/ http://127.0.0.1:8070/` 转发时会剥掉 `/rogue/`
    前缀，并带上 `X-BJTU-Mount: /rogue`（见 Apache 的 `00-bjtu-rogue.conf`）。
    旧 8080 waitress 入口也是在包装层里做同一件事（`launch_native_test.py`）：
    不还原的话 `reverse()` 生成的 `/admin/enter/...` 管理后台链接会丢掉 `/rogue`。

    只信任本机 Apache 带来的头；直连 8070 的请求不加前缀。
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            headers = {name.lower(): value for name, value in scope.get("headers", [])}
            client = scope.get("client") or ("", 0)
            if client[0] == "127.0.0.1" and headers.get(b"x-bjtu-mount") == b"/rogue":
                path = scope.get("path", "")
                # Django 的 ASGIRequest 约定 scope["path"] 含挂载前缀，再用
                # root_path 剥掉前缀去匹配路由；所以这里把 Apache 剥掉的 /rogue 补回去。
                if not (path == "/rogue" or path.startswith("/rogue/")):
                    path = "/rogue" + (path if path.startswith("/") else "/" + path)
                scope = {**scope, "path": path, "root_path": "/rogue"}
        return await self.app(scope, receive, send)


# 必须在上面 get_asgi_application() 之后 import（routing → consumers → models）
from apps.coop.routing import websocket_urlpatterns  # noqa: E402

application = ProtocolTypeRouter(
    {
        "http": MountPathMiddleware(django_asgi_app),
        "websocket": URLRouter(websocket_urlpatterns),
    }
)
