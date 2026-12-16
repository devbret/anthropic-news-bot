import { PAGE_SIZE } from "./config.js";
import { el, els, formatDayTime, formatNumber, safeHref } from "./dom.js";
import { runColorVar } from "./runs.js";
import { renderSummary } from "./summary.js";
import { chartsState, renderCharts } from "./charts.js";
import { updateAnalysisButton } from "./analysis.js";
import { state } from "./state.js";

function applyFilters() {
  const needle = state.search.trim().toLowerCase();
  state.filtered = state.stories.filter((s) => {
    if (state.type === "hot" && !s.hot) return false;
    if (!needle) return true;
    return (
      s.title.toLowerCase().includes(needle) ||
      s.source.toLowerCase().includes(needle) ||
      s.story.toLowerCase().includes(needle)
    );
  });
}

function buildCard(story) {
  const li = el("li", "card");

  li.appendChild(
    el(
      "div",
      "card-time",
      Number.isFinite(story.time) ? formatDayTime(story.time) : "unknown",
    ),
  );

  const bodyEl = el("div", "card-body");
  const title = el("h3", "card-title");
  const href = safeHref(story.url);
  if (href) {
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = story.title;
    title.appendChild(link);
  } else {
    title.textContent = story.title;
  }
  bodyEl.appendChild(title);

  if (story.story) {
    const text =
      story.story.length > 280
        ? `${story.story.slice(0, 280).trimEnd()}...`
        : story.story;
    bodyEl.appendChild(el("p", "card-desc", text));
  }

  const meta = el("div", "card-meta");
  if (story.hot) meta.appendChild(el("span", "badge badge-hot", "Super-hot"));
  if (state.loadedRuns.length > 1) {
    const runBadge = el("span", "badge badge-run");
    const dot = el("span", "run-dot");
    dot.style.background = runColorVar(story.runId);
    runBadge.appendChild(dot);
    runBadge.appendChild(document.createTextNode(story.runLabel));
    meta.appendChild(runBadge);
  }
  meta.appendChild(el("span", "", story.source));
  bodyEl.appendChild(meta);

  li.appendChild(bodyEl);
  return li;
}

export function renderList() {
  els.stories.textContent = "";

  const sorted = [...state.filtered].sort((a, b) => {
    const ta = Number.isFinite(a.time) ? a.time : -Infinity;
    const tb = Number.isFinite(b.time) ? b.time : -Infinity;
    return tb - ta;
  });

  const visible = sorted.slice(0, state.visibleCount);
  for (const story of visible) {
    els.stories.appendChild(buildCard(story));
  }

  if (!sorted.length) {
    els.stories.appendChild(
      el("li", "empty-list", "No stories match the current filters."),
    );
  }

  els.resultCount.textContent = sorted.length
    ? `Showing ${formatNumber(visible.length)} of ${formatNumber(sorted.length)} stories, newest first`
    : "";
  els.resultsBadge.textContent = formatNumber(sorted.length);
  els.pager.hidden = visible.length >= sorted.length;
}

export function renderFiltered() {
  applyFilters();
  renderList();
  updateAnalysisButton();
  if (state.tab === "analytics") renderCharts();
  else chartsState.stale = true;
}

export function renderAll() {
  renderSummary();
  state.visibleCount = PAGE_SIZE;
  renderFiltered();
}