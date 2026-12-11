"""联机 WebSocket 路由。"""
from django.urls import path

from .consumers import CoopConsumer

websocket_urlpatterns = [
    path("ws/coop/<str:code>/", CoopConsumer.as_asgi()),
]
