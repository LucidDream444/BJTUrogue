"""创建/更新管理员账号（幂等）。

课程演示默认账号：`403` / `temp123456`。生产环境请用
`DJANGO_ADMIN_PASSWORD` 或 `--password` 覆盖，不要长期使用默认密码。
"""
import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "创建或更新管理员账号（默认 403 / temp123456，可用参数覆盖）"

    def add_arguments(self, parser):
        parser.add_argument("--username", default="403")
        parser.add_argument(
            "--password",
            default=os.environ.get("DJANGO_ADMIN_PASSWORD", "temp123456"),
        )
        parser.add_argument(
            "--reset-password",
            action="store_true",
            help="账号已存在时也重置密码（默认只在新建时设置）",
        )

    def handle(self, *args, **options):
        User = get_user_model()
        username = options["username"]
        password = options["password"]
        user, created = User.objects.get_or_create(username=username)
        user.is_staff = True
        user.is_superuser = True
        user.is_active = True
        if created or options["reset_password"] or not user.has_usable_password():
            user.set_password(password)
        user.save()
        verb = "已创建" if created else "已更新"
        self.stdout.write(self.style.SUCCESS(f"管理员 {username} {verb}"))
