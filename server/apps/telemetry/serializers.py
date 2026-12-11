from rest_framework import serializers
from django.conf import settings


class TelemetryEventItemSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=64)
    client_ts = serializers.DateTimeField()
    payload = serializers.JSONField(default=dict)


class TelemetryBatchSerializer(serializers.Serializer):
    anon_id = serializers.UUIDField()
    client_version = serializers.CharField(max_length=32)
    events = TelemetryEventItemSerializer(many=True)

    def validate_events(self, value):
        if len(value) > settings.CLIENT_INPUT_LIMITS["telemetry_batch"]:
            raise serializers.ValidationError("遥测批次过大")
        return value
