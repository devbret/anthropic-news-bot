import json
import os
from typing import Any, Dict, List

from anthropic import Anthropic

from py.config import ANTHROPIC_MODEL, logger

anthropic_client = Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))

MAX_ARTICLES_FOR_CLAUDE = 5000

CLAUDE_DECISION_SCHEMA = {
    "type": "object",
    "properties": {
        "is_hot": {"type": "boolean"},
        "reason": {"type": "string"},
        "related_keywords": {"type": "array", "items": {"type": "string"}},
        "super_hot_articles": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "index": {"type": "integer"},
                    "reason": {"type": "string"},
                },
                "required": ["index", "reason"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["is_hot", "reason", "related_keywords", "super_hot_articles"],
    "additionalProperties": False,
}


def _articles_for_prompt(articles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [
        {
            "index": i,
            "title": a.get("title"),
            "source": a.get("source"),
            "description": a.get("description"),
        }
        for i, a in enumerate(articles[:MAX_ARTICLES_FOR_CLAUDE])
    ]


def ask_claude_for_next_keywords(keyword: str, articles: List[Dict[str, Any]]) -> Dict[str, Any]:
    logger.info(f"Sending {len(articles)} articles to Claude for keyword '{keyword}'")

    fallback = {
        "is_hot": False,
        "reason": "",
        "related_keywords": [],
        "super_hot_articles": [],
    }

    if not articles:
        return {**fallback, "reason": "No articles to analyze."}

    compact = _articles_for_prompt(articles)
    shown = len(compact)

    prompt = (
        "You are a news-discovery agent analyzing a batch of articles from NewsAPI.\n\n"
        f'ROOT SEARCH: "{keyword}"\n\n'
        f'ARTICLES (the zero-based "index" field identifies each article; {shown} shown):\n'
        f"{json.dumps(compact, indent=2)}\n\n"
        "TASK:\n"
        "1. Analyze whether this keyword is producing new, interesting, or emerging stories.\n"
        "2. Suggest 0-3 related keywords worth searching next, only if they look hot or "
        "emerging. Keep each 1-3 words.\n"
        "3. Identify 0-5 stories from THIS batch that are especially time-sensitive, central "
        "to the trend, or high-impact relative to the others.\n"
        f'   Reference each by its zero-based "index" (0 to {shown - 1}), with a short reason.'
    )

    try:
        response = anthropic_client.messages.create(
            model=ANTHROPIC_MODEL,
            max_tokens=1500,
            messages=[{"role": "user", "content": prompt}],
            extra_body={
                "output_config": {
                    "format": {"type": "json_schema", "schema": CLAUDE_DECISION_SCHEMA}
                }
            },
        )
    except Exception as e:
        logger.error(f"Claude API call failed for '{keyword}': {e}")
        return {**fallback, "reason": f"Claude error: {e}"}

    if response.stop_reason not in ("end_turn", "stop_sequence"):
        logger.warning(f"Claude stopped early for '{keyword}': stop_reason={response.stop_reason}")
        return {**fallback, "reason": f"Claude stopped early: {response.stop_reason}"}

    text = next((b.text for b in response.content if getattr(b, "type", None) == "text"), "")
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as e:
        logger.error(f"Could not parse structured output for '{keyword}': {e}")
        return {**fallback, "reason": f"Invalid JSON from Claude: {e}"}

    logger.info(f"Claude decision for '{keyword}': {parsed}")
    return parsed