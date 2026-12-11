"""API shape/range checks; no game balance or SQL interpretation lives here."""
import json
from django.conf import settings
from rest_framework import serializers


class StrictIntegerField(serializers.IntegerField):
    def to_internal_value(self, data):
        if type(data) is not int:
            raise serializers.ValidationError("必须是 JSON 整数")
        return super().to_internal_value(data)


class StrictInputMixin:
    def to_internal_value(self, data):
        unknown = set(data) - set(self.fields)
        readonly = {key for key in data if key in self.fields and self.fields[key].read_only}
        if unknown or readonly:
            raise serializers.ValidationError({key: "不允许提交此字段" for key in unknown | readonly})
        return super().to_internal_value(data)


def validate_profile(profile):
    limits = settings.CLIENT_INPUT_LIMITS
    if not isinstance(profile, dict):
        raise serializers.ValidationError("profile 必须是对象")
    try:
        encoded = json.dumps(profile, ensure_ascii=False, allow_nan=False).encode("utf-8")
    except (ValueError, TypeError):
        raise serializers.ValidationError('存档包含非有限或无法序列化的数值')
    if len(encoded) > limits["profile_bytes"]:
        raise serializers.ValidationError("存档超过大小限制")
    version = profile.get("schemaVersion")
    if type(version) is not int or version not in limits["profile_schemas"]:
        raise serializers.ValidationError("不支持的存档版本")
    revision = profile.get("revision")
    if type(revision) is not int or not 1 <= revision <= limits["counter"]:
        raise serializers.ValidationError("revision 必须是范围内的正整数")

    def check(value, depth=0):
        if depth > limits["json_depth"]:
            raise serializers.ValidationError("存档嵌套过深")
        if isinstance(value, dict):
            if len(value) > limits["collection"]:
                raise serializers.ValidationError("存档字段过多")
            for key, child in value.items():
                if len(key) > limits["string"] or key in {"__proto__", "constructor", "prototype"}:
                    raise serializers.ValidationError("无效字段名")
                check(child, depth + 1)
        elif isinstance(value, list):
            if len(value) > limits["collection"]:
                raise serializers.ValidationError("存档数组过长")
            for child in value:
                check(child, depth + 1)
        elif isinstance(value, str) and len(value) > limits["string"]:
            raise serializers.ValidationError("存档文本过长")
        elif isinstance(value, (int, float)) and not isinstance(value, bool):
            if not -limits["safe_integer"] <= value <= limits["safe_integer"]:
                raise serializers.ValidationError("存档数值越界")

    check(profile)
    for name in ("currency", "stats", "upgrades"):
        fields = profile.get(name, {})
        if not isinstance(fields, dict):
            raise serializers.ValidationError(f"{name} 必须是对象")
        for value in fields.values():
            if type(value) is not int or not 0 <= value <= limits["counter"]:
                raise serializers.ValidationError(f"{name} 必须包含范围内的非负整数")
    stats = profile.get("stats", {})
    if stats.get("wins", 0) > stats.get("runs", 0) or stats.get("deaths", 0) > stats.get("runs", 0):
        raise serializers.ValidationError("局数统计不一致")
    settings_data = profile.get('settings', {})
    if not isinstance(settings_data, dict):
        raise serializers.ValidationError('settings 必须是对象')
    for key in ['bgmVolume', 'sfxVolume']:
        value = settings_data.get(key, 0)
        if type(value) not in [int, float] or not 0 <= value <= 1:
            raise serializers.ValidationError('音量必须是 0 到 1 的数值')
    if settings_data.get('displayMode', 'windowed') not in ['windowed', 'fullscreen']:
        raise serializers.ValidationError('无效的显示模式')
    if 'bossSkillSfx' in settings_data and type(settings_data['bossSkillSfx']) is not bool:
        raise serializers.ValidationError('音效开关必须是布尔值')
    selected = profile.get('selected', {})
    if not isinstance(selected, dict) or selected.get('difficulty', 'normal') not in ['easy', 'normal', 'hard']:
        raise serializers.ValidationError('无效的难度')
    if 'characterId' in selected and (not isinstance(selected['characterId'], str) or len(selected['characterId']) > 64):
        raise serializers.ValidationError('无效的角色 ID')
    unlocks = profile.get('unlocks', {})
    if not isinstance(unlocks, dict):
        raise serializers.ValidationError('unlocks 必须是对象')
    collections = [unlocks.get('characters', []), unlocks.get('skills', []), profile.get('encounteredEnemyKinds', []), profile.get('claimedAchievements', [])]
    for collection in collections:
        if not isinstance(collection, list) or any(not isinstance(item, str) or len(item) > 128 for item in collection):
            raise serializers.ValidationError('解锁记录必须是 ID 数组')
    onboarding = profile.get('onboarding', {})
    if not isinstance(onboarding, dict) or ('tutorialSeen' in onboarding and type(onboarding['tutorialSeen']) is not bool):
        raise serializers.ValidationError('无效的引导状态')
    return profile
