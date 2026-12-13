from __future__ import annotations

import asyncio
import ssl
from functools import cache

import httpx
from django.conf import settings

from .errors import ProviderError, ProviderRateLimited

USER_AGENT = "weather-aware-truck-routing/1.0"
RETRY_STATUSES = {502, 503, 504}
RETRY_DELAY_S = 0.6


@cache
def ssl_context() -> ssl.SSLContext:
    return ssl.create_default_context()


def make_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        timeout=httpx.Timeout(settings.PROVIDER_TIMEOUT_S, connect=5.0),
        headers={"User-Agent": USER_AGENT},
        limits=httpx.Limits(max_connections=20),
        verify=ssl_context(),
    )


async def get_json(
    client: httpx.AsyncClient,
    provider: str,
    url: str,
    params: dict,
    json_body: dict | None = None,
    *,
    headers: dict | None = None,
    retries: int = 1,
) -> tuple[int, object]:
    for attempt in range(retries + 1):
        last = attempt == retries
        try:
            if json_body is None:
                response = await client.get(url, params=params, headers=headers)
            else:
                response = await client.post(url, params=params, json=json_body, headers=headers)
        except httpx.TimeoutException as exc:
            if last:
                raise ProviderError(provider, "request timed out") from exc
        except httpx.TransportError as exc:
            if last:
                raise ProviderError(provider, f"request failed: {exc.__class__.__name__}") from exc
        else:
            if response.status_code not in RETRY_STATUSES or last:
                break
        await asyncio.sleep(RETRY_DELAY_S * (attempt + 1))

    if response.status_code == 429:
        raise ProviderRateLimited(provider, "rate limit exceeded, try again later", 429)
    try:
        body = response.json()
    except ValueError as exc:
        raise ProviderError(provider, "response was not JSON", response.status_code) from exc
    return response.status_code, body
