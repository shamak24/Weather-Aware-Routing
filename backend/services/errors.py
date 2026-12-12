from __future__ import annotations


class ProviderError(Exception):
    def __init__(self, provider: str, message: str, status_code: int | None = None):
        super().__init__(f"{provider}: {message}")
        self.provider = provider
        self.message = message
        self.status_code = status_code


class ProviderRateLimited(ProviderError):
    pass


class ProviderNotConfigured(ProviderError):
    pass


class NoRouteFound(ProviderError):
    pass


class WeatherUnavailable(ProviderError):
    pass
