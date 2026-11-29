from rest_framework import serializers

from .models import RunMode, RunOutcome, RunScore


class RunScoreSubmitSerializer(serializers.Serializer):
    anon_id = serializers.UUIDField(write_only=True)
    submission_id = serializers.UUIDField()
    run_id = serializers.CharField(max_length=64, allow_blank=True, default="")
    mode = serializers.ChoiceField(choices=RunMode.choices)
    outcome = serializers.ChoiceField(choices=RunOutcome.choices)
    character_id = serializers.CharField(max_length=32, allow_blank=True, default="")
    difficulty = serializers.CharField(max_length=16, allow_blank=True, default="")
    depth = serializers.IntegerField(min_value=0)
    kills = serializers.IntegerField(min_value=0)
    cleared_rooms = serializers.IntegerField(min_value=0)
    elapsed_ms = serializers.IntegerField(min_value=0)
    run_coins_earned = serializers.IntegerField(min_value=0)
    run_coins_spent = serializers.IntegerField(min_value=0)
    score = serializers.IntegerField(min_value=0)
    client_version = serializers.CharField(max_length=32, allow_blank=True, default="")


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
