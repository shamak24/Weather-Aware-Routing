"""Request validation. Responses are shaped in ``presenters``."""

from __future__ import annotations

from django.utils.dateparse import parse_datetime
from rest_framework import serializers

from domain.sampling import ALLOWED_INTERVALS_MI

MAX_LOAD_LBS = 80_000  # US federal gross limit; a load can't exceed it


class PointSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)
    label = serializers.CharField(required=False, allow_blank=True, max_length=200)


class AwareDateTimeField(serializers.DateTimeField):
    """Rejects naive timestamps instead of silently assuming the server's timezone."""

    def to_internal_value(self, value):
        parsed = parse_datetime(value) if isinstance(value, str) else None
        if parsed is None or parsed.tzinfo is None:
            self.fail("naive")
        return super().to_internal_value(value)

    default_error_messages = {
        **serializers.DateTimeField.default_error_messages,
        "naive": "Use an ISO 8601 timestamp with a timezone offset, e.g. 2026-12-12T06:00-06:00.",
    }


class PlanRequestSerializer(serializers.Serializer):
    origin = PointSerializer()
    destination = PointSerializer()
    departure = AwareDateTimeField()
    load_lbs = serializers.FloatField(min_value=0, max_value=MAX_LOAD_LBS)
    interval_mi = serializers.ChoiceField(choices=ALLOWED_INTERVALS_MI)


class HeatmapRequestSerializer(serializers.Serializer):
    paths = serializers.ListField(
        child=serializers.ListField(
            child=serializers.ListField(child=serializers.FloatField(), min_length=2, max_length=2),
            min_length=2,
            max_length=5000,
        ),
        min_length=1,
        max_length=3,
        help_text="Route paths as [[lat, lon], ...] (a few hundred points each is plenty).",
    )
    start = AwareDateTimeField()
    hours = serializers.IntegerField(min_value=1, max_value=48, default=48)
    load_lbs = serializers.FloatField(min_value=0, max_value=MAX_LOAD_LBS)

    def validate_paths(self, paths):
        for path in paths:
            for lat, lon in path:
                if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    raise serializers.ValidationError("coordinates out of range")
        return [[(lat, lon) for lat, lon in path] for path in paths]
