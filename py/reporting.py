import json
import os
import time
from datetime import datetime
from typing import Any, Dict, List

from py.config import OUTPUT_DIR, RUN_DIR, RUN_ID, RUN_STARTED, logger

SEP = "=" * 80
SUB = "-" * 80


def _txt_path(filename: str) -> str:
    return os.path.splitext(filename)[0] + ".txt"


def format_timeline_txt(stories: List[Dict[str, Any]], heading: str) -> str:
    lines: List[str] = [heading, f"Total stories: {len(stories)}", SEP, ""]

    if not stories:
        lines.append("(no stories)")
        return "\n".join(lines) + "\n"

    for i, s in enumerate(stories, start=1):
        title = s.get("title") or "(untitled)"
        source = s.get("source") or "Unknown source"
        timestamp = s.get("timestamp") or "unknown time"
        url = s.get("url") or ""
        story = (s.get("story") or "").strip()

        lines.append(f"[{i}] {title}")
        lines.append(f"    Source:    {source}")
        lines.append(f"    Published: {timestamp}")
        if url:
            lines.append(f"    URL:       {url}")
        if story:
            lines.append("")
            lines.append(f"    {story}")
        lines.append("")
        lines.append(SUB)
        lines.append("")

    return "\n".join(lines) + "\n"


def format_log_txt(log: Dict[str, Any]) -> str:
    ts = log.get("timestamp")
    try:
        ts_str = datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S") if ts else "unknown"
    except (TypeError, ValueError, OSError):
        ts_str = str(ts)

    searches = log.get("searches", []) or []
    super_hot = log.get("super_hot_articles", []) or []

    lines: List[str] = [
        "NEWS DISCOVERY AGENT - RUN LOG",
        SEP,
        f"Root keyword:             {log.get('root_keyword')}",
        f"Run time:                 {ts_str}",
        f"Quota used:               {log.get('quota_used')}",
        f"Total searches:           {len(searches)}",
        f"Total super-hot articles: {len(super_hot)}",
        SEP,
        "",
    ]

    for n, search in enumerate(searches, start=1):
        keyword = search.get("keyword")
        article_count = search.get("article_count", 0)
        decision = search.get("claude_decision", {}) or {}
        articles = search.get("articles", []) or []
        batch_hot = search.get("super_hot_articles", []) or []
        related = decision.get("related_keywords", []) or []

        lines.append(f'SEARCH {n}: "{keyword}"  ({article_count} articles)')
        lines.append(SUB)
        lines.append("Claude decision:")
        lines.append(f"    is_hot: {decision.get('is_hot')}")
        lines.append(f"    reason: {decision.get('reason', '')}")
        lines.append(f"    related_keywords: {', '.join(related) if related else '(none)'}")
        lines.append("")

        lines.append("Articles:")
        if not articles:
            lines.append("    (none)")
        for idx, a in enumerate(articles):
            title = a.get("title") or "(untitled)"
            source = a.get("source") or "Unknown"
            published = a.get("publishedAt") or "unknown time"
            url = a.get("url") or ""
            desc = (a.get("description") or "").strip()
            lines.append(f"    [{idx}] {title}")
            lines.append(f"         Source: {source} | Published: {published}")
            if url:
                lines.append(f"         URL: {url}")
            if desc:
                lines.append(f"         {desc}")
        lines.append("")

        if batch_hot:
            lines.append("Super-hot from this search:")
            for art in batch_hot:
                title = art.get("title") or "(untitled)"
                rank = art.get("super_hot_rank")
                reason = art.get("super_hot_reason", "")
                lines.append(f"    - {title} (rank {rank})")
                if reason:
                    lines.append(f"      {reason}")
            lines.append("")

        lines.append(SEP)
        lines.append("")

    lines.append("SUPER-HOT ARTICLES (all searches)")
    lines.append(SEP)
    if not super_hot:
        lines.append("(none)")
    for art in super_hot:
        title = art.get("title") or "(untitled)"
        source = art.get("source") or "Unknown"
        keyword = art.get("source_keyword") or ""
        reason = art.get("super_hot_reason", "")
        url = art.get("url") or ""
        published = art.get("publishedAt") or "unknown time"
        lines.append("")
        lines.append(f"* {title}")
        lines.append(f"    Source:       {source}")
        lines.append(f"    From keyword: {keyword}")
        lines.append(f"    Published:    {published}")
        if url:
            lines.append(f"    URL:          {url}")
        if reason:
            lines.append(f"    Why hot:      {reason}")

    return "\n".join(lines) + "\n"


def save_log(log_data: Dict[str, Any], filename: str):
    logger.info(f"Saving log file: {filename}")
    with open(filename, "w", encoding="utf-8") as f:
        json.dump(log_data, f, indent=2)

    txt_filename = _txt_path(filename)
    logger.info(f"Saving log text file: {txt_filename}")
    with open(txt_filename, "w", encoding="utf-8") as f:
        f.write(format_log_txt(log_data))


def save_super_hot_timeline(stories: List[Dict[str, Any]], filename: str):
    logger.info(f"Saving super hot timeline file: {filename}")
    payload = {"stories": stories}
    with open(filename, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    txt_filename = _txt_path(filename)
    logger.info(f"Saving super hot timeline text file: {txt_filename}")
    with open(txt_filename, "w", encoding="utf-8") as f:
        f.write(format_timeline_txt(stories, "SUPER HOT NEWS TIMELINE"))


def save_all_stories_timeline(stories: List[Dict[str, Any]], filename: str):
    logger.info(f"Saving all stories timeline file: {filename}")
    payload = {"stories": stories}
    with open(filename, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    txt_filename = _txt_path(filename)
    logger.info(f"Saving all stories timeline text file: {txt_filename}")
    with open(txt_filename, "w", encoding="utf-8") as f:
        f.write(format_timeline_txt(stories, "ALL STORIES TIMELINE"))


def save_run_manifest(log: Dict[str, Any], super_hot_count: int, all_stories_count: int) -> str:
    manifest = {
        "run_id": RUN_ID,
        "root_keyword": log.get("root_keyword"),
        "started_at": log.get("timestamp"),
        "started_at_iso": RUN_STARTED.isoformat(timespec="seconds"),
        "finished_at": time.time(),
        "finished_at_iso": datetime.now().isoformat(timespec="seconds"),
        "quota_used": log.get("quota_used"),
        "search_count": len(log.get("searches", [])),
        "keywords_searched": [s.get("keyword") for s in log.get("searches", [])],
        "providers_used": sorted(
            {p for s in log.get("searches", []) for p in s.get("providers", [])}
        ),
        "super_hot_count": super_hot_count,
        "all_stories_count": all_stories_count,
        "files": {
            "log": "news_agent_log.json",
            "super_hot": "news_super_hot.json",
            "all_stories": "news_all_stories.json",
        },
    }

    manifest_filename = os.path.join(RUN_DIR, "manifest.json")
    logger.info(f"Saving run manifest: {manifest_filename}")
    with open(manifest_filename, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    return manifest_filename


def rebuild_runs_index() -> str:
    runs: List[Dict[str, Any]] = []

    for entry in sorted(os.listdir(OUTPUT_DIR)):
        manifest_path = os.path.join(OUTPUT_DIR, entry, "manifest.json")
        if not entry.startswith("run_") or not os.path.isfile(manifest_path):
            continue
        try:
            with open(manifest_path, "r", encoding="utf-8") as f:
                runs.append(json.load(f))
        except (OSError, json.JSONDecodeError) as e:
            logger.warning(f"Skipping unreadable manifest {manifest_path}: {e}")

    runs.sort(key=lambda r: r.get("started_at") or 0)

    index_filename = os.path.join(OUTPUT_DIR, "index.json")
    logger.info(f"Rebuilding runs index ({len(runs)} runs): {index_filename}")
    with open(index_filename, "w", encoding="utf-8") as f:
        json.dump({"runs": runs}, f, indent=2)

    return index_filename