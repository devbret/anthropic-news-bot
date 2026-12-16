import json

ADAPTIVE_THINKING_MODELS = (
    "claude-opus-4-6",
    "claude-opus-4-7",
    "claude-opus-4-8",
    "claude-sonnet-4-6",
    "claude-sonnet-5",
    "claude-fable-5",
    "claude-mythos-5",
)

SYSTEM_PROMPT = (
    "You are a sharp news analyst. You are given the 'super-hot' stories that "
    "an automated news-discovery agent flagged as especially time-sensitive or "
    "high-impact, along with the agent's stated reason for flagging each one "
    "and context about the discovery runs they came from.\n\n"
    "Write a compare/contrast analysis of these stories as a set. Structure it "
    "in markdown with '##' section headings, and keep it concrete - refer to "
    "stories by their titles. Cover:\n"
    "1. Common threads - the clusters or narratives these stories form, and "
    "which stories belong to each.\n"
    "2. Contrasts and tensions - where stories disagree, compete, or pull in "
    "different directions.\n"
    "3. How the story developed over time, using the publish timestamps.\n"
    "4. What is driving the heat - why these stories are surfacing now.\n"
    "5. Outliers - anything that does not fit the clusters, and whether it "
    "looks like noise or an early signal.\n"
    "6. What to watch next - concrete follow-up questions or keywords.\n\n"
    "If the set is small or one-note, say so plainly rather than padding the "
    "analysis. Do not invent facts beyond the provided text; if an excerpt is "
    "too thin to support a claim, note the uncertainty."
)


def build_user_prompt(payload):
    stories = payload.get("stories") or []
    runs = payload.get("runs") or []

    lines = [
        "Here are the super-hot stories currently in view in the dashboard, "
        "as JSON. `agent_reason` is why the discovery agent flagged the story "
        "(may be missing), `keyword` is the search that surfaced it, and "
        "`excerpt` is the available story text (often truncated).",
        "",
        "DISCOVERY RUNS:",
        json.dumps(runs, indent=2),
        "",
        f"SUPER-HOT STORIES ({len(stories)}):",
        json.dumps(stories, indent=2),
    ]
    return "\n".join(lines)