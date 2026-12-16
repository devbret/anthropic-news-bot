export const els = {
  emptyState: document.getElementById("empty-state"),
  emptyMessage: document.getElementById("empty-message"),
  runPicker: document.getElementById("run-picker"),
  runPickerToggle: document.getElementById("run-picker-toggle"),
  runPickerMenu: document.getElementById("run-picker-menu"),
  runPickerList: document.getElementById("run-picker-list"),
  runPickerNote: document.getElementById("run-picker-note"),
  themeToggle: document.getElementById("theme-toggle"),
  dashboard: document.getElementById("dashboard"),
  summary: document.getElementById("summary"),
  search: document.getElementById("search"),
  typeFilter: document.getElementById("type-filter"),
  tabs: document.querySelectorAll(".tabs [role='tab']"),
  resultsBadge: document.getElementById("results-badge"),
  panelResults: document.getElementById("panel-results"),
  panelAnalytics: document.getElementById("panel-analytics"),
  analyzeButton: document.getElementById("analyze-button"),
  analysisStatus: document.getElementById("analysis-status"),
  analysisOutput: document.getElementById("analysis-output"),
  charts: document.getElementById("charts"),
  resultCount: document.getElementById("result-count"),
  stories: document.getElementById("stories"),
  pager: document.getElementById("pager"),
  showMore: document.getElementById("show-more"),
  showAll: document.getElementById("show-all"),
  tooltip: document.getElementById("tooltip"),
};

export function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

export function debounce(fn, wait) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function safeHref(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {}
  return null;
}

export async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export function formatDayTime(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "unknown";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function setEmptyMessage(nodes) {
  els.emptyMessage.textContent = "";
  for (const node of nodes) els.emptyMessage.appendChild(node);
}

export function cssVarValue(name) {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

export function clientPoint(svgNode, x, y) {
  const rect = svgNode.getBoundingClientRect();
  return [rect.left + x, rect.top + y];
}