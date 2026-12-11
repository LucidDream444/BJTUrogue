from rest_framework import serializers
from django.conf import settings
from config.input_validation import StrictInputMixin, StrictIntegerField

from .models import RunMode, RunOutcome, RunScore


class RunScoreSubmitSerializer(StrictInputMixin, serializers.Serializer):
    anon_id = serializers.UUIDField(write_only=True)
    submission_id = serializers.UUIDField()
    run_id = serializers.CharField(max_length=64, allow_blank=True, default="")
    mode = serializers.ChoiceField(choices=RunMode.choices)
    outcome = serializers.ChoiceField(choices=RunOutcome.choices)
    character_id = serializers.CharField(max_length=32, allow_blank=True, default="")
    difficulty = serializers.ChoiceField(choices=["easy", "normal", "hard"])
    depth = StrictIntegerField(min_value=0, max_value=settings.CLIENT_INPUT_LIMITS["counter"])
    kills = StrictIntegerField(min_value=0, max_value=settings.CLIENT_INPUT_LIMITS["counter"])
    cleared_rooms = StrictIntegerField(min_value=0, max_value=settings.CLIENT_INPUT_LIMITS["counter"])
    elapsed_ms = StrictIntegerField(min_value=1, max_value=settings.CLIENT_INPUT_LIMITS["elapsed_ms"])
    run_coins_earned = StrictIntegerField(min_value=0, max_value=settings.CLIENT_INPUT_LIMITS["counter"])
    run_coins_spent = StrictIntegerField(min_value=0, max_value=settings.CLIENT_INPUT_LIMITS["counter"])
    score = StrictIntegerField(min_value=0, max_value=settings.CLIENT_INPUT_LIMITS["score"])
    client_version = serializers.CharField(max_length=32, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["mode"] == RunMode.BOSSRUSH and attrs["score"] != 0:
            raise serializers.ValidationError("BOSSRUSH 按耗时排名，score 必须为 0")
        return attrs


class RunScoreReadSerializer(serializers.ModelSerializer):
    rank = serializers.SerializerMethodField()
    player_name = serializers.SerializerMethodField()

    class Meta:
        model = RunScore
        fields = [
            "rank",
            "player_name",
            "mode",
            "outcome",
            "character_id",
            "difficulty",
            "depth",
            "kills",
            "cleared_rooms",
            "elapsed_ms",
            "run_coins_earned",
            "score",
            "created_at",
        ]

    def get_rank(self, obj):
        return self.context.get("ranks", {}).get(obj.pk)

    def get_player_name(self, obj):
        user = getattr(obj.player, "user", None)
        return user.username if user else "匿名玩家"
