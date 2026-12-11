from django.conf import settings
from django.http import FileResponse, JsonResponse
from django.urls import path, re_path
from django.views.static import serve
from .urls import urlpatterns as api_urls


def download_home(request):
    """8080 根路径：网页版测试构建；下载页由 8090 的独立静态服务提供。"""
    index = settings.WHITENOISE_ROOT / 'index.html'
    if not index.is_file():
        return JsonResponse({'status': 'preparing', 'detail': '客户端发布准备中，原有数据保持不变'})
    response = FileResponse(index.open('rb'), content_type='text/html; charset=utf-8')
    response['Cache-Control'] = 'no-cache'
    return response


urlpatterns = [
    path('', download_home, name='native-download'),
    re_path(r'^media/(?P<path>.*)$', serve, {'document_root': settings.MEDIA_ROOT}),
] + api_urls
