"""??? CI ????????????????????????????"""
from .settings import *  # noqa: F401,F403

DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
SECRET_KEY = 'isolated-tests-only-at-least-thirty-two-characters'
CLIENT_RATE_LIMITS = {key: 10000 for key in CLIENT_RATE_LIMITS}
