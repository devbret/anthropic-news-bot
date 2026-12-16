import os

from py.agent import run_daily_news_agent
from py.config import DAILY_QUOTA, ROOT_KEYWORD, logger
from py.providers import active_providers


def main():
    logger.info("=== Executing agent script ===")

    if not ROOT_KEYWORD:
        logger.error("ROOT_KEYWORD is missing. Please set it in your .env file.")
        raise SystemExit(1)

    if not active_providers:
        logger.error("No news provider is configured. Set GNEWS_API_KEY or NEWSAPI_KEY in your .env file.")
        raise SystemExit(1)

    if not os.getenv("ANTHROPIC_API_KEY"):
        logger.error("ANTHROPIC_API_KEY is missing. Please set it in your .env file.")
        raise SystemExit(1)

    try:
        logger.info(f"Starting daily agent run with root keyword: '{ROOT_KEYWORD}'")
        log_file, super_hot_file, all_stories_file = run_daily_news_agent(ROOT_KEYWORD, DAILY_QUOTA)
        logger.info(
            f"Agent run complete. "
            f"log={log_file}, super_hot={super_hot_file}, all_stories={all_stories_file}"
        )
    except Exception as e:
        logger.exception(f"Agent encountered an unhandled error: {e}")
        raise


if __name__ == "__main__":
    main()