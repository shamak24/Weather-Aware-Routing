import logging


def test_http_client_does_not_log_request_urls():
    assert logging.getLogger("httpx").getEffectiveLevel() >= logging.WARNING
