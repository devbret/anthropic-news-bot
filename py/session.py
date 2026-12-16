import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry


def build_session():
    retry = Retry(
        total=3,
        read=3,
        connect=3,
        backoff_factor=0.7,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=frozenset(["GET"]),
        respect_retry_after_header=True,
        raise_on_status=False,
    )
    adapter = HTTPAdapter(max_retries=retry)
    session = requests.Session()
    session.headers.update({"User-Agent": "AnthropicNewsBot/1.0"})
    session.mount("http://", adapter)
    session.mount("https://", adapter)
    return session


http_session = build_session()