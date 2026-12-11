"""Shared HTTP plumbing for provider adapters."""

from __future__ import annotations

import ssl
from functools import cache

import httpx
from django.conf import settings

from .errors import ProviderError, ProviderRateLimited

USER_AGENT = "weather-aware-truck-routing/1.0"


@cache
def ssl_context() -> ssl.SSLContext:
    """Built once per process: loading the CA bundle is slow (~0.5 s on Windows)."""
    return ssl.create_default_context()


def make_client() -> httpx.AsyncClient:
    """A client for one request's lifetime. Cheap to create thanks to the shared SSL context,
    and safe under both WSGI (fresh event loop per request) and ASGI."""
    return httpx.AsyncClient(
        timeout=httpx.Timeout(settings.PROVIDER_TIMEOUT_S, connect=5.0),
        headers={"User-Agent": USER_AGENT},
        limits=httpx.Limits(max_connections=20),
        verify=ssl_context(),
    )


async def get_json(
    client: httpx.AsyncClient, provider: str, url: str, params: dict
) -> tuple[int, object]:
    """GET and decode JSON, translating transport failures and rate limits into ProviderErrors.

    Returns ``(status_code, body)`` so callers can interpret provider-specific error bodies.
    """
    try:
        response = await client.get(url, params=params)
    except httpx.TimeoutException as exc:
        raise ProviderError(provider, "request timed out") from exc
    except httpx.HTTPError as exc:
        raise ProviderError(provider, f"request failed: {exc.__class__.__name__}") from exc

    if response.status_code == 429:
        raise ProviderRateLimited(provider, "rate limit exceeded, try again later", 429)
    try:
        body = response.json()
    except ValueError as exc:
        raise ProviderError(provider, "response was not JSON", response.status_code) from exc
    return response.status_code, body
