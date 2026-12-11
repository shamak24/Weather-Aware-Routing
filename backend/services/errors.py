"""Errors raised by provider adapters. The API layer maps them to HTTP responses."""

from __future__ import annotations


class ProviderError(Exception):
    """A third-party service failed or returned something unusable."""

    def __init__(self, provider: str, message: str, status_code: int | None = None):
        super().__init__(f"{provider}: {message}")
        self.provider = provider
        self.message = message
        self.status_code = status_code


class ProviderRateLimited(ProviderError):
    """The provider refused the request because a quota was exhausted."""


class ProviderNotConfigured(ProviderError):
    """A required API key is missing."""


class NoRouteFound(ProviderError):
    """The routing provider could not connect origin and destination."""


class WeatherUnavailable(ProviderError):
    """No forecast exists for a requested place/time (e.g. beyond the forecast horizon)."""
