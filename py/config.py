import logging
import os
from datetime import datetime

from dotenv import load_dotenv

load_dotenv()

OUTPUT_DIR = "output"

RUN_STARTED = datetime.now()
RUN_ID = RUN_STARTED.strftime("run_%Y-%m-%d_%H-%M-%S")
RUN_DIR = os.path.join(OUTPUT_DIR, RUN_ID)
os.makedirs(RUN_DIR, exist_ok=True)

logging.basicConfig(
    filename=os.path.join(RUN_DIR, "agent_runtime.log"),
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s"
)

logger = logging.getLogger(__name__)
console_handler = logging.StreamHandler()
console_handler.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(message)s"))
logger.addHandler(console_handler)

logger.info("=== Starting News Discovery Agent ===")
logger.info(f"Run output directory: {RUN_DIR}")

NEWS_API_KEY = os.getenv("NEWSAPI_KEY", "").strip()
NEWS_BASE_URL = "https://newsapi.org/v2/everything"
DAILY_QUOTA = int(os.getenv("DAILY_QUOTA", "50"))
ROOT_KEYWORD = os.getenv("ROOT_KEYWORD")
PAGE_SIZE = int(os.getenv("PAGE_SIZE", "100"))

GNEWS_API_KEY = os.getenv("GNEWS_API_KEY", "").strip()
GNEWS_BASE_URL = os.getenv("GNEWS_BASE_URL", "https://gnews.io/api/v4").strip()
GNEWS_LANG = os.getenv("GNEWS_LANG", "en").strip()
GNEWS_COUNTRY = os.getenv("GNEWS_COUNTRY", "us").strip()
GNEWS_MAX = int(os.getenv("GNEWS_MAX", "100"))
GNEWS_TIMEOUT = int(os.getenv("GNEWS_TIMEOUT", "15"))

ANTHROPIC_MODEL = os.getenv("ANTHROPIC_MODEL", "claude-haiku-4-5")


def redact_keys(message: str) -> str:
    for secret in (NEWS_API_KEY, GNEWS_API_KEY):
        if secret:
            message = message.replace(secret, "***")
    return message


def build_provider_order():
    order = []
    if GNEWS_API_KEY:
        order.append("gnews")
    if NEWS_API_KEY:
        order.append("newsapi")
    return order


active_providers = build_provider_order()

logger.info(f"Loaded config: ROOT_KEYWORD={ROOT_KEYWORD}, PAGE_SIZE={PAGE_SIZE}, DAILY_QUOTA={DAILY_QUOTA}")
logger.info(f"Anthropic model: {ANTHROPIC_MODEL}")
logger.info(f"News providers (in order): {active_providers or 'none configured'}")