"""联机房间业务逻辑：建房、加入、房码生成。"""
import secrets
from datetime import timedelta

from django.utils import timezone

from django.db import IntegrityError, transaction

from .models import CoopRoom

# 房码字母表：去掉易混字符 0/O、1/I/L，6 位，靠人工抄写也不容易看错。
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 6


class RoomNotFoundError(Exception):
    """凭码找不到房间。"""


class RoomFullError(Exception):
    """房间已有访客，不允许再加入。"""


class CoopService:
    @staticmethod
    def _mint_code() -> str:
        return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(_CODE_LENGTH))

    @staticmethod
    def create() -> CoopRoom:
        """建房：生成一个不重复的房码。碰撞时重试，绝不覆盖已有房间。"""
        # 懒清理超过 6 小时的旧房间，避免断线保持重连期间不删库导致表无限增长。
        CoopRoom.objects.filter(
            created_at__lt=timezone.now() - timedelta(hours=6)
        ).delete()
        for _ in range(16):
            code = CoopService._mint_code()
            try:
                with transaction.atomic():
                    return CoopRoom.objects.create(code=code)
            except IntegrityError:
                # 极小概率撞码，换一个再来。
                continue
        raise RuntimeError("连续 16 次房码碰撞，疑似异常")

    @staticmethod
    def join(code: str) -> CoopRoom:
        """访客凭码加入。房间不存在抛 `RoomNotFoundError`，已满抛 `RoomFullError`。"""
        code = code.strip().upper()
        with transaction.atomic():
            room = (
                CoopRoom.objects.select_for_update()
                .filter(code=code)
                .first()
            )
            if room is None:
                raise RoomNotFoundError(code)
            if room.has_guest:
                raise RoomFullError(code)
            room.mark_guest_joined()
            return room

    @staticmethod
    def get(code: str) -> CoopRoom | None:
        return CoopRoom.objects.filter(code=code.strip().upper()).first()
