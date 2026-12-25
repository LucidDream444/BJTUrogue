"""Windows 原生部署专用设置：在标准 settings 之上加 whitenoise。

whitenoise 负责两件事：
- 在 URL 根路径托管客户端构建产物（dist，放在 BASE_DIR/game），index.html 落到 /；
- 在 /static/ 托管 Django 自身静态（admin 等，需先 collectstatic）。

Django 的 URL 路由仍处理 /api/* 与 /admin/*。
"""
from .settings import *  # noqa: F401,F403

# 线上由 Apache 用 HTTPS `/rogue/` 反代到 8070，并设置 X-Forwarded-Proto: https。
# 不认这个头的话 request.scheme 还是 http，同源 Origin 校验会把网页端 API 挡成 403，
# 管理后台登录的 CSRF 校验也会失败（旧 8080 的 settings_native.py 同样设置了这两条）。
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
CSRF_TRUSTED_ORIGINS = ["https://www.xyxy123.cn"]

INSTALLED_APPS = ["whitenoise.runserver_nostatic"] + INSTALLED_APPS

# GameCacheMiddleware 必须在 WhiteNoise 之前：WhiteNoise 在请求阶段直接返回，
# 放在它后面的响应中间件拿不到那个响应；放在它前面才能覆盖 Cache-Control。
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "config.game_cache.GameCacheMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
] + [m for m in MIDDLEWARE if m != "django.middleware.security.SecurityMiddleware"]

# 客户端 dist 就放在 server/game/ 下
WHITENOISE_ROOT = BASE_DIR / "game"

# 根路径 / 指向 SPA 首页（whitenoise 不处理裸 /）
ROOT_URLCONF = "config.urls_win"
