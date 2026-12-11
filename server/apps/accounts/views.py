import hashlib
import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model, login
from django.http import HttpResponseForbidden
from django.shortcuts import redirect
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import AdminLoginToken
from .serializers import ClaimResponseSerializer, ClaimSerializer, RegisterSerializer
from .services import ClaimConflictError, ClaimService, InvalidAnonIdError

User = get_user_model()

# 一次性链接只要够浏览器打开即可；过期短，降低被转发的风险。
ADMIN_LOGIN_TOKEN_TTL = timedelta(minutes=2)


def _token_hash(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]


class AdminSessionView(APIView):
    """把游戏 JWT 登录态桥接成管理后台访问。

    网页端：在同一个浏览器里建立 Django session，并返回一次性链接。
    原生客户端：登录请求发生在游戏的网络栈里，系统浏览器拿不到这里的
    session；返回带一次性令牌的地址，浏览器打开后由 `admin_login_enter`
    建立 session，再进入自写的 `/admin/dashboard/` 看板。
    """

    permission_classes = [IsAuthenticated]

    @extend_schema(request=None, responses={200: None, 401: None, 403: None})
    def post(self, request):
        if not request.user.is_staff:
            raise PermissionDenied("需要管理员权限")
        login(
            request,
            request.user,
            backend="django.contrib.auth.backends.ModelBackend",
        )
        raw = secrets.token_urlsafe(32)
        now = timezone.now()
        # 顺手清掉自己过期的令牌，表不会随登录次数无限增长。
        AdminLoginToken.objects.filter(user=request.user, expires_at__lt=now).delete()
        AdminLoginToken.objects.create(
            user=request.user,
            token_hash=_token_hash(raw),
            expires_at=now + ADMIN_LOGIN_TOKEN_TTL,
        )
        response = Response({"url": reverse("admin-login-enter", args=[raw])})
        response["Cache-Control"] = "no-store"
        return response


@never_cache
@require_GET
def admin_login_enter(request, token):
    """一次性登录链接：校验令牌 → 建立 Django session → 跳转自写看板。"""
    now = timezone.now()
    entry = (
        AdminLoginToken.objects.select_related("user")
        .filter(token_hash=_token_hash(token), used_at__isnull=True, expires_at__gt=now)
        .first()
    )
    if entry is None or not entry.user.is_active or not entry.user.is_staff:
        return HttpResponseForbidden("登录链接已失效，请回到游戏重新打开管理后台。")
    # 原子地标记“已使用”，并发点开同一个链接也只有一个请求能建立 session。
    consumed = (
        AdminLoginToken.objects.filter(pk=entry.pk, used_at__isnull=True)
        .update(used_at=now)
    )
    if not consumed:
        return HttpResponseForbidden("登录链接已失效，请回到游戏重新打开管理后台。")
    login(
        request,
        entry.user,
        backend="django.contrib.auth.backends.ModelBackend",
    )
    return redirect("staff-dashboard")


class ClaimView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        request=ClaimSerializer,
        responses={200: ClaimResponseSerializer, 401: None, 409: None},
    )
    def post(self, request):
        ser = ClaimSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            player = ClaimService.claim(request.user, ser.validated_data["anon_id"])
        except ClaimConflictError:
            return Response(
                {"detail": "该匿名档案已被其他账号绑定"},
                status=status.HTTP_409_CONFLICT,
            )
        except InvalidAnonIdError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {
                "claimed": True,
                "anon_id": str(player.anon_id),
                "feedback_count": player.tickets.count(),
                "telemetry_count": player.telemetry_events.count(),
            }
        )


class CurrentAccountView(APIView):
    """只读返回当前 JWT 对应账号的稳定标识。"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({
            "id": str(request.user.pk),
            "username": request.user.get_username(),
            "is_staff": request.user.is_staff,
        })
