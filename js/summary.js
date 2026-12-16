import { el, els, formatNumber } from "./dom.js";
import { state } from "./state.js";

function addStat(value, label, detail, valueClass) {
  const stat = el("div", "stat");
  stat.appendChild(
    el("div", `stat-value${valueClass ? ` ${valueClass}` : ""}`, value),
  );
  if (detail) stat.appendChild(el("div", "stat-detail", detail));
  stat.appendChild(el("div", "stat-label", label));
  els.summary.appendChild(stat);
}

export function renderSummary() {
  els.summary.textContent = "";

  const stories = state.stories;
  const hotCount = stories.filter((s) => s.hot).length;
  const searches = state.loadedRuns.reduce(
    (sum, entry) => sum + (entry.run.quota_used || 0),
    0,
  );
  const keywords = new Set(
    state.loadedRuns.flatMap((entry) => entry.run.keywords_searched || []),
  );

  const times = stories.map((s) => s.time).filter(Number.isFinite);
  let span = "-";
  if (times.length) {
    const fmt = (ms) =>
      new Date(ms).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
    const lo = fmt(Math.min(...times));
    const hi = fmt(Math.max(...times));
    span = lo === hi ? lo : `${lo} - ${hi}`;
  }

  addStat(
    formatNumber(state.loadedRuns.length),
    state.loadedRuns.length === 1 ? "run selected" : "runs selected",
  );
  addStat(formatNumber(stories.length), "stories");
  addStat(formatNumber(hotCount), "super-hot");
  addStat(formatNumber(searches), "searches");
  addStat(formatNumber(keywords.size), "keywords");
  addStat(span, "story dates", undefined, "stat-value-range");
}