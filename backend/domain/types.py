"""Core value types shared across the domain package."""

from __future__ import annotations

from dataclasses import dataclass
from enum import IntEnum

LatLon = tuple[float, float]


class RiskLevel(IntEnum):
    """Ordered risk levels. The integer value doubles as the numeric risk score."""

    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

    @property
    def label(self) -> str:
        return _LABELS[self]

    @property
    def key(self) -> str:
        """Stable snake_case identifier used in API payloads."""
        return self.name.lower()


_LABELS = {
    RiskLevel.LOW: "Low",
    RiskLevel.MODERATE: "Moderate",
    RiskLevel.HIGH: "High",
    RiskLevel.SEVERE: "Severe",
    RiskLevel.NO_TRAVEL: "No Travel",
}


@dataclass(frozen=True, slots=True)
class Weather:
    """Forecast conditions at one place and time, in the units the risk rules use."""

    wind_mph: float
    rain_in_hr: float
    snow_in_hr: float
    gust_mph: float | None = None  # informational only; rules use sustained wind
