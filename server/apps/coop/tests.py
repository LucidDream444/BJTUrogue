"""联机房间 REST 接口与 WebSocket 中继的测试。"""
from asgiref.sync import async_to_sync
from channels.routing import URLRouter
from channels.testing import WebsocketCommunicator
from django.test import TransactionTestCase
from rest_framework import status
from rest_framework.test import APITestCase

from .consumers import _registry
from .models import CoopRoom
from .routing import websocket_urlpatterns


class RoomApiTests(APITestCase):
    def test_create_returns_six_char_code(self):
        resp = self.client.post("/api/coop/rooms/")
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        code = resp.data["room_code"]
        self.assertEqual(len(code), 6)
        self.assertTrue(code.isupper())
        self.assertTrue(CoopRoom.objects.filter(code=code).exists())

    def test_join_then_full(self):
        resp = self.client.post("/api/coop/rooms/")
        code = resp.data["room_code"]

        joined = self.client.post(f"/api/coop/rooms/{code}/join/")
        self.assertEqual(joined.status_code, status.HTTP_200_OK)
        self.assertEqual(joined.data["role"], "guest")

        again = self.client.post(f"/api/coop/rooms/{code}/join/")
        self.assertEqual(again.status_code, status.HTTP_409_CONFLICT)

    def test_join_nonexistent(self):
        resp = self.client.post("/api/coop/rooms/DOESNT/join/")
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)

    def test_join_case_insensitive(self):
        code = self.client.post("/api/coop/rooms/").data["room_code"]
        resp = self.client.post(f"/api/coop/rooms/{code.lower()}/join/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)


class CoopRelayTests(TransactionTestCase):
    """用 WebsocketCommunicator 验证房主↔访客的消息中继。

    注意：`WebsocketCommunicator` 的所有 await 必须跑在**同一个事件循环**里，
    所以每个用例把整套收发塞进一个 `async def inner()`，再 `async_to_sync(inner)()`。
    """

    def setUp(self):
        _registry.clear()
        self.application = URLRouter(websocket_urlpatterns)

    def _communicator(self, code, role):
        return WebsocketCommunicator(self.application, f"/ws/coop/{code}/?role={role}")

    def test_two_peers_relay_messages(self):
        CoopRoom.objects.create(code="ABC123")

        async def inner():
            host = self._communicator("ABC123", "host")
            guest = self._communicator("ABC123", "guest")

            connected, _ = await host.connect()
            self.assertTrue(connected)
            connected, _ = await guest.connect()
            self.assertTrue(connected)

            # 双方连上后，各收到对方已就位的 peer_joined。
            self.assertEqual(
                await guest.receive_json_from(), {"type": "peer_joined", "role": "host"}
            )
            self.assertEqual(
                await host.receive_json_from(), {"type": "peer_joined", "role": "guest"}
            )

            # 房主 → 访客：原样转发。
            await host.send_json_to({"type": "sync", "seq": 1})
            self.assertEqual(await guest.receive_json_from(), {"type": "sync", "seq": 1})

            # 访客 → 房主：原样转发。
            await guest.send_json_to({"type": "input", "seq": 2})
            self.assertEqual(await host.receive_json_from(), {"type": "input", "seq": 2})

            # 一方断开，另一方收到 peer_left。
            await host.disconnect()
            self.assertEqual(await guest.receive_json_from(), {"type": "peer_left"})

            await guest.disconnect()

        async_to_sync(inner)()

    def test_bad_role_rejected(self):
        CoopRoom.objects.create(code="ABC123")

        async def inner():
            conn = WebsocketCommunicator(self.application, "/ws/coop/ABC123/?role=observer")
            connected, _ = await conn.connect()
            self.assertTrue(connected)
            msg = await conn.receive_json_from()
            self.assertEqual(msg["type"], "error")
            self.assertEqual(msg["code"], "bad_role")
            await conn.disconnect()

        async_to_sync(inner)()

    def test_unknown_room_rejected(self):
        async def inner():
            conn = self._communicator("NOPE99", "host")
            connected, _ = await conn.connect()
            self.assertTrue(connected)
            msg = await conn.receive_json_from()
            self.assertEqual(msg["type"], "error")
            self.assertEqual(msg["code"], "room_not_found")
            await conn.disconnect()

        async_to_sync(inner)()

    def test_duplicate_role_rejected(self):
        CoopRoom.objects.create(code="ABC123")

        async def inner():
            host1 = self._communicator("ABC123", "host")
            connected, _ = await host1.connect()
            self.assertTrue(connected)

            host2 = self._communicator("ABC123", "host")
            connected, _ = await host2.connect()
            self.assertTrue(connected)
            msg = await host2.receive_json_from()
            self.assertEqual(msg["type"], "error")
            self.assertEqual(msg["code"], "role_taken")

            await host1.disconnect()
            await host2.disconnect()

        async_to_sync(inner)()
