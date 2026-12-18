from django.urls import path

from .views import RoomCreateView, RoomJoinView

urlpatterns = [
    path("rooms/", RoomCreateView.as_view(), name="coop-room-create"),
    path("rooms/<str:code>/join/", RoomJoinView.as_view(), name="coop-room-join"),
]
