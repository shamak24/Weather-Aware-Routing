import httpx

from services.http import ssl_context


def http_client() -> httpx.AsyncClient:
    """A fresh client (requests are intercepted by respx) without per-test TLS setup cost."""
    return httpx.AsyncClient(verify=ssl_context())
