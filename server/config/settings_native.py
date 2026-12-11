"""Separate native-client API process, retaining the explicitly configured live DB."""
from .settings_win import *  # noqa: F401,F403

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
CSRF_TRUSTED_ORIGINS = ["https://www.xyxy123.cn"]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
MEDIA_ROOT = Path(os.environ.get("DJANGO_MEDIA_ROOT", str(BASE_DIR / "media")))
STATIC_ROOT = Path(os.environ.get("DJANGO_STATIC_ROOT", str(BASE_DIR / "staticfiles")))
WHITENOISE_ROOT = Path(
    os.environ.get("DJANGO_WEB_ROOT")
    or os.environ.get("DJANGO_DOWNLOAD_ROOT")
    or str(BASE_DIR / "game")
)
ROOT_URLCONF = "config.urls_native"
