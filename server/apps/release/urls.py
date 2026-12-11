# 发布/回退通过 Django Admin 操作，不暴露公开 REST 端点（UC11：维护入口仅供项目组使用）。
from django.urls import path
from .views import client_release

urlpatterns = [path('client/', client_release, name='client-release')]
