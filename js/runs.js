import { MAX_RUN_COLORS, OUTPUT_BASE_URL } from "./config.js";
import { cssVarValue, el, els, fetchJson } from "./dom.js";
import { applySelection } from "./selection.js";
import { state } from "./state.js";

export function runById(id) {
  return state.runs.find((run) => run.run_id === id) || null;
}

export function runShortLabel(run) {
  const date = run.started_at_iso ? new Date(run.started_at_iso) : null;
  if (date && !Number.isNaN(date.getTime())) {
    return date.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return run.run_id;
}

export function runLabel(run) {
  const keyword = run.root_keyword ? ` - ${run.root_keyword}` : "";
  return `${runShortLabel(run)}${keyword}`;
}

const runColorSlots = new Map();

export function assignRunSlot(id) {
  if (runColorSlots.has(id)) return;
  const used = new Set(runColorSlots.values());
  for (let slot = 1; slot <= MAX_RUN_COLORS; slot += 1) {
    if (!used.has(slot)) {
      runColorSlots.set(id, slot);
      return;
    }
  }
  runColorSlots.set(id, 0);
}

export function releaseRunSlot(id) {
  runColorSlots.delete(id);
}

export function runColorVar(id) {
  const slot = runColorSlots.get(id);
  return slot ? `var(--series-${slot})` : "var(--series-muted)";
}

export function runColorValue(id) {
  const slot = runColorSlots.get(id);
  return cssVarValue(slot ? `--series-${slot}` : "--series-muted");
}

export function buildRunPicker(runs) {
  els.runPickerList.textContent = "";

  for (const run of runs) {
    const row = el("label", "run-option");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = run.run_id;
    checkbox.addEventListener("change", () =>
      setRunSelected(run.run_id, checkbox.checked),
    );
    row.appendChild(checkbox);
    row.appendChild(el("span", "run-dot"));

    const info = el("span", "run-option-info");
    info.appendChild(el("span", "run-option-title", runLabel(run)));
    row.appendChild(info);
    els.runPickerList.appendChild(row);
  }

  els.runPicker.hidden = false;
}

export function updateRunPickerUI() {
  const selected = new Set(state.selectedRunIds);
  for (const row of els.runPickerList.querySelectorAll(".run-option")) {
    const checkbox = row.querySelector("input");
    const dot = row.querySelector(".run-dot");
    const isSelected = selected.has(checkbox.value);
    checkbox.checked = isSelected;
    dot.style.background = isSelected ? runColorVar(checkbox.value) : "";
  }

  let label;
  if (!selected.size) {
    label = "Choose runs...";
  } else if (selected.size === 1) {
    const run = runById(state.selectedRunIds[0]);
    label = run ? runShortLabel(run) : "1 run selected";
  } else {
    label = `${selected.size} runs selected`;
  }
  els.runPickerToggle.textContent = label;
}

export function setRunMenuOpen(open) {
  els.runPickerMenu.hidden = !open;
  els.runPickerToggle.setAttribute("aria-expanded", String(open));
}

export function setPickerNote(message) {
  els.runPickerNote.textContent = message;
  els.runPickerNote.hidden = !message;
}

export function setRunSelected(id, selected) {
  if (selected && state.selectedRunIds.length >= MAX_RUN_COLORS) {
    setPickerNote(`Up to ${MAX_RUN_COLORS} runs at a time.`);
    updateRunPickerUI();
    return;
  }

  const current = new Set(state.selectedRunIds);
  if (selected) current.add(id);
  else current.delete(id);
  state.selectedRunIds = state.runs
    .filter((run) => current.has(run.run_id))
    .map((run) => run.run_id);

  if (selected) assignRunSlot(id);
  else releaseRunSlot(id);

  setPickerNote("");
  updateRunPickerUI();
  applySelection();
}

export function syncRunsParam() {
  const params = new URLSearchParams(window.location.search);
  if (state.selectedRunIds.length) {
    params.set("runs", state.selectedRunIds.join(","));
  } else {
    params.delete("runs");
  }
  const query = params.toString();
  try {
    history.replaceState(
      null,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}`,
    );
  } catch {}
}

const runCache = new Map();

export function loadRun(run) {
  if (!runCache.has(run.run_id)) {
    const promise = fetchRun(run).catch((err) => {
      runCache.delete(run.run_id);
      throw err;
    });
    runCache.set(run.run_id, promise);
  }
  return runCache.get(run.run_id);
}

async function fetchRun(run) {
  const base = `${OUTPUT_BASE_URL}${encodeURIComponent(run.run_id)}/`;
  const files = run.files || {};
  const [allPayload, hotPayload] = await Promise.all([
    fetchJson(
      base + encodeURIComponent(files.all_stories || "news_all_stories.json"),
    ),
    fetchJson(
      base + encodeURIComponent(files.super_hot || "news_super_hot.json"),
    ).catch(() => null),
  ]);

  const hotUrls = new Set(
    ((hotPayload && hotPayload.stories) || [])
      .map((s) => s && s.url)
      .filter(Boolean),
  );

  const label = runShortLabel(run);
  const stories = ((allPayload && allPayload.stories) || [])
    .filter((s) => s && typeof s === "object")
    .map((s) => ({
      title: s.title || "(untitled)",
      source: s.source || "Unknown source",
      story: (s.story || "")
        .replace(/\s*(?:\.{3}|\u2026)?\s*\[\+?\d+\s*chars\]\s*$/, "")
        .trim(),
      url: s.url || "",
      time: Date.parse(s.timestamp || ""),
      hot: hotUrls.has(s.url),
      runId: run.run_id,
      runLabel: label,
    }));

  return { run, stories };
}

const logCache = new Map();
const logResults = new Map();
const logHotInfo = new Map();

export { logCache, logResults, logHotInfo };

export function loadRunLog(run) {
  if (!logCache.has(run.run_id)) {
    const base = `${OUTPUT_BASE_URL}${encodeURIComponent(run.run_id)}/`;
    const file = (run.files && run.files.log) || "news_agent_log.json";
    const promise = fetchJson(base + encodeURIComponent(file))
      .then((payload) => {
        const hotInfo = {};
        for (const art of (payload && payload.super_hot_articles) || []) {
          if (art && art.url) {
            hotInfo[art.url] = {
              reason: art.super_hot_reason || "",
              keyword: art.source_keyword || "",
            };
          }
        }
        logHotInfo.set(run.run_id, hotInfo);
        const searches = Array.isArray(payload && payload.searches)
          ? payload.searches
          : [];
        return searches.map((s) => ({
          keyword: String((s && s.keyword) || "").trim() || "(unknown)",
          articleCount:
            (s && (s.article_count ?? (s.articles || []).length)) || 0,
        }));
      })
      .catch(() => null)
      .then((stats) => {
        logResults.set(run.run_id, stats);
        if (!logHotInfo.has(run.run_id)) logHotInfo.set(run.run_id, {});
        if (stats === null) logCache.delete(run.run_id);
        return stats;
      });
    logCache.set(run.run_id, promise);
  }
  return logCache.get(run.run_id);
}