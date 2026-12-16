import os
import time
from typing import Any, Dict, List

from py.claude import ask_claude_for_next_keywords
from py.config import DAILY_QUOTA, RUN_DIR, active_providers, logger
from py.providers import search_news
from py.reporting import (
    rebuild_runs_index,
    save_all_stories_timeline,
    save_log,
    save_run_manifest,
    save_super_hot_timeline,
)


def _normalize_keyword(kw: str) -> str:
    return " ".join(kw.split()).lower()


def run_daily_news_agent(root_keyword: str, quota: int = DAILY_QUOTA):
    logger.info(f"Starting agent run with root keyword: {root_keyword}")

    search_queue = [_normalize_keyword(root_keyword)]
    visited: set[str] = set()

    log: Dict[str, Any] = {
        "root_keyword": root_keyword,
        "searches": [],
        "timestamp": time.time(),
        "quota_used": 0,
        "super_hot_articles": []
    }

    while search_queue and log["quota_used"] < quota:
        keyword = search_queue.pop(0)
        logger.info(f"Processing keyword: {keyword}")

        if keyword in visited:
            logger.info(f"Skipping '{keyword}' (already visited)")
            continue
        visited.add(keyword)

        result = search_news(keyword)
        articles = result.get("articles", [])
        logger.info(f"Retrieved {len(articles)} articles for '{keyword}'")

        if result.get("error") and not active_providers:
            logger.error("All news providers failed. Ending the run early with what was collected.")
            break

        decision = ask_claude_for_next_keywords(keyword, articles)

        super_hot_specs = decision.get("super_hot_articles", []) or []
        batch_super_hot: List[Dict[str, Any]] = []

        for idx, spec in enumerate(super_hot_specs):
            art_index = spec.get("index")
            reason = spec.get("reason", "")

            if not isinstance(art_index, int):
                logger.warning(f"Super-hot spec has non-int index for '{keyword}': {spec}")
                continue

            if art_index < 0 or art_index >= len(articles):
                logger.warning(
                    f"Super-hot index out of range for '{keyword}': {art_index} (len={len(articles)})"
                )
                continue

            base_article = articles[art_index].copy()

            enriched = {
                **base_article,
                "source_keyword": keyword,
                "super_hot_reason": reason,
                "super_hot_rank": idx,
            }

            batch_super_hot.append(enriched)
            log["super_hot_articles"].append(enriched)

        log_entry = {
            "keyword": keyword,
            "providers": result.get("providers", []),
            "article_count": len(articles),
            "articles": articles,
            "claude_decision": decision,
            "super_hot_articles": batch_super_hot,
        }
        log["searches"].append(log_entry)
        log["quota_used"] += 1

        logger.info(f"Quota used: {log['quota_used']}/{quota}")

        next_keywords = decision.get("related_keywords", [])
        logger.info(f"Claude suggests next keywords: {next_keywords}")

        for kw in next_keywords:
            norm = _normalize_keyword(kw)
            if norm and norm not in visited and norm not in search_queue:
                logger.info(f"Adding '{norm}' to search queue")
                search_queue.append(norm)

        if len(search_queue) > 100:
            logger.warning("Search queue grew too large. Stopping early.")
            break

    log_filename = os.path.join(RUN_DIR, "news_agent_log.json")
    save_log(log, log_filename)
    logger.info(f"=== Agent run complete. Log saved to {log_filename} ===")

    seen_urls: set[str] = set()
    timeline_stories: List[Dict[str, Any]] = []

    for art in log.get("super_hot_articles", []):
        url = art.get("url")
        if not url or url in seen_urls:
            continue
        seen_urls.add(url)

        timeline_stories.append(
            {
                "title": art.get("title"),
                "source": art.get("source"),
                "story": art.get("content") or art.get("description") or "",
                "timestamp": art.get("publishedAt"),
                "url": url,
            }
        )

    super_hot_filename = os.path.join(RUN_DIR, "news_super_hot.json")
    save_super_hot_timeline(timeline_stories, super_hot_filename)
    logger.info(f"Super hot timeline saved to {super_hot_filename}")

    all_seen_urls: set[str] = set()
    all_timeline_stories: List[Dict[str, Any]] = []

    for search in log.get("searches", []):
        for art in search.get("articles", []):
            url = art.get("url")
            if not url or url in all_seen_urls:
                continue
            all_seen_urls.add(url)

            all_timeline_stories.append(
                {
                    "title": art.get("title"),
                    "source": art.get("source"),
                    "story": art.get("content") or art.get("description") or "",
                    "timestamp": art.get("publishedAt"),
                    "url": url,
                }
            )

    all_stories_filename = os.path.join(RUN_DIR, "news_all_stories.json")
    save_all_stories_timeline(all_timeline_stories, all_stories_filename)
    logger.info(f"All stories timeline saved to {all_stories_filename}")

    save_run_manifest(log, len(timeline_stories), len(all_timeline_stories))
    rebuild_runs_index()

    logger.info(
        f"=== Agent run complete. Run folder: {RUN_DIR} "
        f"(log={log_filename}, super_hot={super_hot_filename}, all_stories={all_stories_filename}) ==="
    )

    return log_filename, super_hot_filename, all_stories_filename