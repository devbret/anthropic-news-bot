from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List

from py.config import (
    GNEWS_API_KEY,
    GNEWS_BASE_URL,
    GNEWS_COUNTRY,
    GNEWS_LANG,
    GNEWS_MAX,
    GNEWS_TIMEOUT,
    NEWS_API_KEY,
    NEWS_BASE_URL,
    PAGE_SIZE,
    active_providers,
    logger,
    redact_keys,
)
from py.session import http_session


class NewsAuthError(Exception):
    pass


def newsapi_search(keyword: str) -> Dict[str, Any]:
    logger.info(f"Searching NewsAPI for: {keyword}")

    params = {
        "q": keyword,
        "apiKey": NEWS_API_KEY,
        "language": "en",
        "pageSize": PAGE_SIZE,
        "page": 1,
        "sortBy": "publishedAt",
    }

    try:
        resp = http_session.get(NEWS_BASE_URL, params=params, timeout=15)
    except Exception as e:
        logger.error(redact_keys(f"NewsAPI request failed for '{keyword}': {e}"))
        return {"keyword": keyword, "error": str(e), "articles": []}

    if resp.status_code in (401, 403):
        raise NewsAuthError(f"NewsAPI rejected the API key (HTTP {resp.status_code})")

    if resp.status_code != 200:
        logger.error(f"NewsAPI returned HTTP {resp.status_code} for keyword '{keyword}'")
        return {"keyword": keyword, "error": f"HTTP {resp.status_code}", "articles": []}

    try:
        js = resp.json()
    except ValueError:
        logger.error(f"NewsAPI returned invalid JSON for keyword '{keyword}'")
        return {"keyword": keyword, "error": "invalid JSON", "articles": []}

    articles = js.get("articles") or []
    logger.info(f"NewsAPI returned {len(articles)} articles for '{keyword}'")

    normalized = []
    for a in articles:
        normalized.append({
            "title": a.get("title"),
            "source": (a.get("source") or {}).get("name"),
            "author": a.get("author"),
            "description": a.get("description"),
            "content": a.get("content"),
            "url": a.get("url"),
            "publishedAt": a.get("publishedAt"),
        })

    return {
        "keyword": keyword,
        "articles": normalized,
        "count": len(normalized)
    }


def gnews_search(keyword: str) -> Dict[str, Any]:
    logger.info(f"Searching GNews for: {keyword}")

    params = {
        "q": keyword,
        "lang": GNEWS_LANG,
        "country": GNEWS_COUNTRY,
        "max": GNEWS_MAX,
        "page": 1,
        "apikey": GNEWS_API_KEY,
        "expand": "content",
    }

    try:
        resp = http_session.get(
            f"{GNEWS_BASE_URL.rstrip('/')}/search",
            params=params,
            timeout=GNEWS_TIMEOUT,
        )
    except Exception as e:
        logger.error(redact_keys(f"GNews request failed for '{keyword}': {e}"))
        return {"keyword": keyword, "error": str(e), "articles": []}

    if resp.status_code in (401, 403):
        raise NewsAuthError(f"GNews rejected the API key (HTTP {resp.status_code})")

    if resp.status_code != 200:
        logger.error(f"GNews returned HTTP {resp.status_code} for keyword '{keyword}'")
        return {"keyword": keyword, "error": f"HTTP {resp.status_code}", "articles": []}

    try:
        js = resp.json()
    except ValueError:
        logger.error(f"GNews returned invalid JSON for keyword '{keyword}'")
        return {"keyword": keyword, "error": "invalid JSON", "articles": []}

    articles = js.get("articles") or []
    logger.info(f"GNews returned {len(articles)} articles for '{keyword}'")

    normalized = []
    for a in articles:
        normalized.append({
            "title": a.get("title"),
            "source": (a.get("source") or {}).get("name"),
            "author": None,
            "description": a.get("description"),
            "content": a.get("content"),
            "url": a.get("url"),
            "publishedAt": a.get("publishedAt"),
        })

    return {
        "keyword": keyword,
        "articles": normalized,
        "count": len(normalized)
    }


PROVIDER_SEARCHERS = {
    "gnews": gnews_search,
    "newsapi": newsapi_search,
}


def search_news(keyword: str) -> Dict[str, Any]:
    providers = list(active_providers)
    if not providers:
        return {
            "keyword": keyword,
            "error": "no news provider configured",
            "articles": [],
            "providers": [],
        }

    results: Dict[str, Dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=len(providers)) as pool:
        futures = {
            provider: pool.submit(PROVIDER_SEARCHERS[provider], keyword)
            for provider in providers
        }
        for provider, future in futures.items():
            try:
                results[provider] = future.result()
            except NewsAuthError as e:
                logger.error(
                    f"{provider} authentication failed, disabling it for this run: {e}"
                )
                if provider in active_providers:
                    active_providers.remove(provider)
            except Exception as e:
                logger.error(redact_keys(f"{provider} search crashed for '{keyword}': {e}"))

    merged: List[Dict[str, Any]] = []
    seen_urls: set[str] = set()
    providers_ok: List[str] = []
    errors: List[str] = []

    for provider in providers:
        result = results.get(provider)
        if result is None:
            continue
        if result.get("error"):
            errors.append(f"{provider}: {result['error']}")
            continue
        providers_ok.append(provider)
        for article in result.get("articles") or []:
            url = (article.get("url") or "").strip()
            if url in seen_urls:
                continue
            if url:
                seen_urls.add(url)
            article["provider"] = provider
            merged.append(article)

    if not providers_ok:
        joined = "; ".join(errors) or "no provider returned a usable response"
        logger.error(f"No provider returned a usable response for '{keyword}' ({joined})")
        return {"keyword": keyword, "error": joined, "articles": [], "providers": []}

    if errors:
        logger.warning(f"Partial provider failure for '{keyword}': {'; '.join(errors)}")

    logger.info(
        f"Merged {len(merged)} unique articles for '{keyword}' from {', '.join(providers_ok)}"
    )
    return {
        "keyword": keyword,
        "articles": merged,
        "count": len(merged),
        "providers": providers_ok,
    }