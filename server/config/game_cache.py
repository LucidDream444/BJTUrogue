"""Windows 静态资源缓存头。

- 构建产物（main/MainMenuScene/test 的哈希文件）及 public 下的图片/音频：
  一年 immutable；客户端会给 public 资源加 `?v=<build>`，版本变了就是新 URL；
- `/config/*.json`、`/`、`/index.html`、`/test.html`、`/sw.js`：no-cache，发布立即生效。
"""
import re

_HASHED_BUILD_FILE = re.compile(
    r"^/assets/(?:main|MainMenuScene|test)-[A-Za-z0-9_-]+\.(?:js|css|map)$"
)


class GameCacheMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        path = request.path

        if _HASHED_BUILD_FILE.match(path):
            response["Cache-Control"] = "public, max-age=31536000, immutable"
        elif path in ("/", "/index.html", "/test.html", "/sw.js") or path.startswith("/config/"):
            response["Cache-Control"] = "no-cache"
        elif path.startswith("/assets/"):
            response["Cache-Control"] = "public, max-age=31536000, immutable"
        return response
