from django.contrib import admin

from .models import CoopRoom


@admin.register(CoopRoom)
class CoopRoomAdmin(admin.ModelAdmin):
    list_display = ("code", "created_at", "guest_joined_at")
    search_fields = ("code",)
