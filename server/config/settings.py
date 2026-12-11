"""Django 项目配置。

数据库：优先读 Postgres 环境变量（docker-compose 注入）；未设置时回退 SQLite，
便于本地开发与 CI 单测。生产密钥一律走环境变量，代码里不留真实密钥。
"""
import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-insecure-key-change-in-prod")
DEBUG = os.environ.get("DJANGO_DEBUG", "1") == "1"
ALLOWED_HOSTS = [h.strip() for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "*").split(",") if h.strip()]

INSTALLED_APPS = [
    # daphne 必须在最前：它覆盖 `runserver`，让开发服务器也能走 ASGI/WebSocket。
    "daphne",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # 第三方
    "rest_framework",
    "drf_spectacular",
    "channels",
    # 本项目
    "apps.accounts",
    "apps.cloudsave",
    "apps.feedback",
    "apps.telemetry",
    "apps.release",
    "apps.leaderboard",
    "apps.coop",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "config.client_security.ClientSecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# 联机中继：单进程内存通道层即可（2 人房间不需要跨进程 / Redis）。
# 若未来要横向扩到多进程，换成 channels_redis 并把这里指到 Redis。
CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels.layers.InMemoryChannelLayer",
    },
}

# 数据库：Postgres（生产 / docker）或 SQLite（本地 / CI 回退）
if os.environ.get("POSTGRES_DB"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ["POSTGRES_DB"],
            "USER": os.environ.get("POSTGRES_USER", "bjtu"),
            "PASSWORD": os.environ.get("POSTGRES_PASSWORD", "bjtu"),
            "HOST": os.environ.get("POSTGRES_HOST", "db"),
            "PORT": os.environ.get("POSTGRES_PORT", "5432"),
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": Path(os.environ.get("DJANGO_SQLITE_PATH", str(BASE_DIR / "db.sqlite3"))),
            "OPTIONS": {"transaction_mode": "IMMEDIATE", "timeout": 20},
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "zh-hans"
TIME_ZONE = "Asia/Shanghai"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# DRF：匿名优先（反馈/遥测/注册均可匿名），账号相关视图显式加 IsAuthenticated
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.AllowAny",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
}

SPECTACULAR_SETTINGS = {
    "TITLE": "BJTUrogue Server API",
    "DESCRIPTION": "《课后勇者：异次元校园》服务端 API（C3 契约）",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=30),
    "AUTH_HEADER_TYPES": ("Bearer",),
    # 游戏登录走 JWT；默认不写 User.last_login，管理看板会一直显示“从未登录”。
    "UPDATE_LAST_LOGIN": True,
}

# Schema and transport bounds, deliberately separate from game balance.
CLIENT_INPUT_LIMITS = {
    "profile_schemas": list(range(1, 9)), "profile_bytes": 262144,
    "counter": 999999999, "safe_integer": 9007199254740991,
    "json_depth": 16, "collection": 256, "string": 4096,
    "score": 9007199254740991, "elapsed_ms": 604800000,
    "telemetry_batch": 100,
}
CLIENT_AUTHENTICATED_SCORES = os.environ.get("CLIENT_AUTHENTICATED_SCORES", "1") == "1"
DATA_UPLOAD_MAX_MEMORY_SIZE = 2 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 2 * 1024 * 1024
CLIENT_ALLOWED_ORIGINS = [item for item in os.environ.get("CLIENT_ALLOWED_ORIGINS", "bjtu://game,https://localhost").split(',') if item]
CLIENT_RATE_PATHS = {"login": "/api/auth/token/", "register": "/api/auth/register/", "save": "/api/profile/save/", "score": "/api/leaderboard/submit/", "anonymous": "/api/telemetry/", "feedback": "/api/feedback/"}
CLIENT_RATE_LIMITS = {"login": 30, "register": 10, "save": 120, "score": 60, "anonymous": 120, "feedback": 20, "write": 120}
CLIENT_RELEASE_MANIFEST = os.environ.get('CLIENT_RELEASE_MANIFEST', '')
CLIENT_SERVER_VERSION = os.environ.get('CLIENT_SERVER_VERSION', '1.1.0')
CLIENT_DOWNLOAD_REPOSITORY = os.environ.get('CLIENT_DOWNLOAD_REPOSITORY', 'LucidDream444/BJTUrogue')
CLIENT_ENFORCE_VERSIONS = os.environ.get('CLIENT_ENFORCE_VERSIONS', '0') == '1'
if os.environ.get('DJANGO_REQUIRE_EXISTING_DATABASE') == '1':
    from django.core.exceptions import ImproperlyConfigured
    if DATABASES['default']['ENGINE'] == 'django.db.backends.sqlite3' and not Path(DATABASES['default']['NAME']).is_file():
        raise ImproperlyConfigured('Refusing to create a missing production database')
FORCE_SCRIPT_NAME = os.environ.get('DJANGO_SCRIPT_NAME') or None
