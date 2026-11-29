from django.urls import path

from .views import LeaderboardListView, RunScoreCreateView

urlpatterns = [
    path("", LeaderboardListView.as_view(), name="leaderboard-list"),
    path("submit/", RunScoreCreateView.as_view(), name="leaderboard-submit"),
]
