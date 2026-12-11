from django.contrib import admin
from django.contrib.auth import logout
from django.http import JsonResponse
from django.shortcuts import redirect
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.accounts.views import admin_login_enter
from apps.feedback.views import AdminOverviewView, dashboard as staff_dashboard


def health(request):
    return JsonResponse({"status": "ok", "service": "bjtu-rogue-server"})


def logout_to_game(request):
    """退出 Django 管理后台，并让游戏端清掉 JWT（`?logout=1`），回到登录门。"""
    logout(request)
    return redirect(request.META.get('SCRIPT_NAME', '').rstrip('/') + "/?logout=1")


urlpatterns = [
    path("admin/logout-to-game/", logout_to_game, name="logout-to-game"),
    path("admin/enter/<str:token>/", admin_login_enter, name="admin-login-enter"),
    path("admin/dashboard/", staff_dashboard, name="staff-dashboard"),
    path("admin/", admin.site.urls),
    path("api/health/", health, name="health"),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger"),
    path("api/feedback/", include("apps.feedback.urls")),
    path("api/telemetry/", include("apps.telemetry.urls")),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/profile/save/", include("apps.cloudsave.urls")),
    path("api/release/", include("apps.release.urls")),
    path("api/leaderboard/", include("apps.leaderboard.urls")),
    path("api/coop/", include("apps.coop.urls")),
    path("api/admin/overview/", AdminOverviewView.as_view(), name="admin-overview"),
]
