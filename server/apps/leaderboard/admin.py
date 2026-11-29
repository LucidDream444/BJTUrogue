from django.contrib import admin

from .models import RunScore


@admin.register(RunScore)
class RunScoreAdmin(admin.ModelAdmin):
    list_display = (
        "created_at",
        "mode",
        "outcome",
        "player",
        "score",
        "elapsed_ms",
        "character_id",
        "difficulty",
    )
    list_filter = ("mode", "outcome", "difficulty", "character_id")
    search_fields = ("run_id", "player__anon_id", "player__user__username")
    date_hierarchy = "created_at"
    ordering = ("-created_at",)
