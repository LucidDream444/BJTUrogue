"""联机中继消费者：把同一房间的两个 WebSocket 配对并互相转发消息。

房主权威：服务端**不解释**任何游戏状态，只做三件事 ——
1. 校验房码存在、角色合法；
2. 把房主 / 访客的 socket 配对（内存注册表，单进程）；
3. 把一方的 JSON 消息原样转发给另一方。

连接握手：`/ws/coop/<code>/?role=host|guest`。角色冲突（同一角色已有在线连接）
会拒绝，正常刷新页面时旧连接先断开、再重连即可。
"""
import threading
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from .models import CoopRoom

VALID_ROLES = ("host", "guest")

_lock = threading.Lock()
# room_code -> {"host": channel_name | None, "guest": channel_name | None}
# 只在这一个事件循环里读写（Channels 单线程），锁是为了防御性同步，成本可忽略。
_registry: dict[str, dict[str, str | None]] = {}


@database_sync_to_async
def _room_exists(code: str) -> bool:
    return CoopRoom.objects.filter(code=code).exists()


@database_sync_to_async
def _delete_room(code: str) -> None:
    CoopRoom.objects.filter(code=code).delete()


class CoopConsumer(AsyncJsonWebsocketConsumer):
    room_code: str | None = None
    role: str | None = None

    async def connect(self) -> None:
        self.room_code = self.scope["url_route"]["kwargs"]["code"].strip().upper()
        query = parse_qs((self.scope.get("query_string") or b"").decode("utf-8", "ignore"))
        role = (query.get("role") or [""])[0].lower()
        if role not in VALID_ROLES:
            await self._reject("bad_role", "role 必须是 host 或 guest")
            return
        if not await _room_exists(self.room_code):
            await self._reject("room_not_found", "房间不存在或已关闭")
            return

        other_role = "guest" if role == "host" else "host"
        with _lock:
            room = _registry.setdefault(self.room_code, {"host": None, "guest": None})
            taken = room[role] is not None
            if not taken:
                room[role] = self.channel_name
                peer = room[other_role]

        if taken:
            # 该角色已有在线连接，拒绝以免两条连接互相抢消息。
            await self._reject("role_taken", f"角色 {role} 已在线")
            return

        self.role = role
        await self.accept()
        if peer is not None:
            # 通知对方：你有了一个 peer（其角色 = 我的角色）。
            await self.channel_layer.send(peer, {"type": "coop.peer_joined", "role": role})
            # 通知自己：你的 peer 已经在场。
            await self.send_json({"type": "peer_joined", "role": other_role})

    async def _reject(self, code: str, detail: str) -> None:
        await self.accept()
        await self.send_json({"type": "error", "code": code, "detail": detail})
        await self.close(code=4000)

    async def receive_json(self, content, **kwargs) -> None:
        """把消息原样转发给同房间的另一方。"""
        if self.role is None or self.room_code is None:
            return
        with _lock:
            room = _registry.get(self.room_code)
            if room is None:
                return
            peer = room["guest" if self.role == "host" else "host"]
        if peer is not None:
            await self.channel_layer.send(peer, {"type": "coop.relay", "payload": content})

    async def disconnect(self, code) -> None:
        if self.role is None or self.room_code is None:
            return
        other_role = "guest" if self.role == "host" else "host"
        with _lock:
            room = _registry.get(self.room_code)
            if room is not None and room[self.role] == self.channel_name:
                room[self.role] = None
                peer = room[other_role]
                if room["host"] is None and room["guest"] is None:
                    _registry.pop(self.room_code, None)
                    room_closed = True
                else:
                    room_closed = False
            else:
                peer = None
                room_closed = False
        if room_closed:
            # 双方都断开了，清掉房间记录，避免越积越多。
            await _delete_room(self.room_code)
        if peer is not None:
            await self.channel_layer.send(peer, {"type": "coop.peer_left"})

    # ---- 服务器主动投递的事件 ----

    async def coop_relay(self, event) -> None:
        await self.send_json(event["payload"])

    async def coop_peer_joined(self, event) -> None:
        await self.send_json({"type": "peer_joined", "role": event["role"]})

    async def coop_peer_left(self, event) -> None:
        await self.send_json({"type": "peer_left"})
