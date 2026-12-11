from rest_framework import serializers
from django.conf import settings
from config.input_validation import StrictInputMixin, StrictIntegerField, validate_profile

from .models import CloudSave


class CloudSaveReadSerializer(serializers.ModelSerializer):
    class Meta:
        model = CloudSave
        fields = ["payload", "schema_version", "revision", "updated_at"]
        read_only_fields = fields


class CloudSaveUploadSerializer(StrictInputMixin, serializers.Serializer):
    """上传请求。`profile` 是完整 `ProfileData` 载荷（内部字段仍为客户端 camelCase，
    服务端不解释）；`base_revision` 是客户端上次见到的云端修订号（从未同步过填 0）。"""

    base_revision = StrictIntegerField(min_value=0, max_value=settings.CLIENT_INPUT_LIMITS["counter"])
    profile = serializers.JSONField()

    def validate_profile(self, value):
        return validate_profile(value)
