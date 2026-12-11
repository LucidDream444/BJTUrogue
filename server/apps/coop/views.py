"""联机房间 REST 接口：建房 / 加入。匿名即可（房码本身就是入场凭证）。"""
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .services import CoopService, RoomFullError, RoomNotFoundError


class RoomCreateView(APIView):
    """建房：`POST /api/coop/rooms/`，返回 6 位房码，供访客凭码加入。"""

    permission_classes = [AllowAny]

    @extend_schema(responses={201: None})
    def post(self, request):
        room = CoopService.create()
        return Response({"room_code": room.code}, status=status.HTTP_201_CREATED)


class RoomJoinView(APIView):
    """加入：`POST /api/coop/rooms/<code>/join/`。房满返回 409。"""

    permission_classes = [AllowAny]

    @extend_schema(responses={200: None, 404: None, 409: None})
    def post(self, request, code):
        try:
            room = CoopService.join(code)
        except RoomNotFoundError:
            return Response(
                {"detail": "房间不存在或已关闭"}, status=status.HTTP_404_NOT_FOUND
            )
        except RoomFullError:
            return Response(
                {"detail": "房间已满"}, status=status.HTTP_409_CONFLICT
            )
        return Response({"room_code": room.code, "role": "guest"})
