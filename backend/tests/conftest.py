import httpx

from services.http import ssl_context


def http_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(verify=ssl_context())
