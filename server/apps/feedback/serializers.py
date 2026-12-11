from rest_framework import serializers

from .models import FeedbackTicket
from .services import FeedbackService


class FeedbackSerializer(serializers.ModelSerializer):
    anon_id = serializers.UUIDField(write_only=True)

    class Meta:
        model = FeedbackTicket
        fields = [
            "id",
            "anon_id",
            "category",
            "severity",
            "title",
            "description",
            "repro_steps",
            "client_version",
            "client_platform",
            "attachment",
            "status",
            "created_at",
        ]
        read_only_fields = ["id", "status", "created_at"]

    def create(self, validated_data):
        anon_id = validated_data.pop("anon_id")
        request = self.context.get("request")
        user = getattr(request, "user", None)
        # 未登录（游客/本地模式）提交时打上标记；之后即使 claim 绑定了账号，
        # 管理看板也仍按“游客”命名，不会把游客反馈改记到后来的账号名下。
        guest_submitted = not (user is not None and user.is_authenticated)
        return FeedbackService.create_ticket(
            anon_id, guest_submitted=guest_submitted, **validated_data
        )
