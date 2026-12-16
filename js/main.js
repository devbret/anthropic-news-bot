import {
  MAX_RUN_COLORS,
  PAGE_SIZE,
  RUNS_INDEX_URL,
  THEMES,
} from "./config.js";
import { debounce, el, els, fetchJson, setEmptyMessage } from "./dom.js";
import {
  assignRunSlot,
  buildRunPicker,
  setRunMenuOpen,
  updateRunPickerUI,
} from "./runs.js";
import { applySelection } from "./selection.js";
import { renderFiltered, renderList } from "./stories.js";
import { setTab } from "./tabs.js";
import { applyTheme } from "./theme.js";
import { runAnalysis } from "./analysis.js";
import { state } from "./state.js";

async function tryAutoLoad() {
  if (!window.location.protocol.startsWith("http")) {
    setEmptyMessage([
      document.createTextNode(
        "This page needs to be served over HTTP to read run data. From the repo directory, start ",
      ),
      el("code", "", "python3 -m http.server"),
      document.createTextNode(" and open "),
      el("code", "", "http://localhost:8000/"),
      document.createTextNode("."),
    ]);
    return;
  }

  let index;
  try {
    index = await fetchJson(RUNS_INDEX_URL);
  } catch {
    setEmptyMessage([
      document.createTextNode("No runs found. Run the agent first with "),
      el("code", "", "python3 app.py"),
      document.createTextNode(", then reload this page."),
    ]);
    return;
  }

  const runs = (index.runs || []).filter((run) => run && run.run_id);
  if (!runs.length) {
    setEmptyMessage([
      document.createTextNode("The runs index is empty. Run the agent with "),
      el("code", "", "python3 app.py"),
      document.createTextNode(", then reload this page."),
    ]);
    return;
  }

  runs.sort((a, b) => (b.started_at || 0) - (a.started_at || 0));
  state.runs = runs;
  buildRunPicker(runs);

  const requested = (
    new URLSearchParams(window.location.search).get("runs") || ""
  )
    .split(",")
    .filter(Boolean);
  const available = new Set(runs.map((run) => run.run_id));
  const valid = requested
    .filter((id) => available.has(id))
    .slice(0, MAX_RUN_COLORS);
  const wanted = new Set(valid.length ? valid : [runs[0].run_id]);
  state.selectedRunIds = runs
    .filter((run) => wanted.has(run.run_id))
    .map((run) => run.run_id);

  for (const id of state.selectedRunIds) assignRunSlot(id);
  updateRunPickerUI();
  await applySelection();
}

function init() {
  if (typeof d3 === "undefined") {
    setEmptyMessage([
      document.createTextNode("Could not load D3 from "),
      el("code", "", "vendor/d3.v7.min.js"),
      document.createTextNode(" - the file is missing."),
    ]);
    return;
  }

  const themeParam = new URLSearchParams(window.location.search).get("theme");
  let storedTheme = null;
  try {
    storedTheme = localStorage.getItem("newsbot-theme");
  } catch {}
  if (THEMES.includes(themeParam)) {
    applyTheme(themeParam, false);
  } else {
    applyTheme(THEMES.includes(storedTheme) ? storedTheme : "auto", false);
  }

  els.themeToggle.addEventListener("click", () => {
    const next = THEMES[(THEMES.indexOf(state.theme) + 1) % THEMES.length];
    applyTheme(next);
  });

  const tabOrder = [...els.tabs];
  tabOrder.forEach((tab, i) => {
    tab.addEventListener("click", () => setTab(tab.dataset.tab));
    tab.addEventListener("keydown", (event) => {
      let target = null;
      if (event.key === "ArrowRight") {
        target = tabOrder[(i + 1) % tabOrder.length];
      } else if (event.key === "ArrowLeft") {
        target = tabOrder[(i - 1 + tabOrder.length) % tabOrder.length];
      } else if (event.key === "Home") {
        target = tabOrder[0];
      } else if (event.key === "End") {
        target = tabOrder[tabOrder.length - 1];
      }
      if (!target) return;
      event.preventDefault();
      setTab(target.dataset.tab);
      target.focus();
    });
  });
  setTab(
    new URLSearchParams(window.location.search).get("tab") === "analytics"
      ? "analytics"
      : "results",
  );

  els.analyzeButton.addEventListener("click", runAnalysis);

  els.runPickerToggle.addEventListener("click", () => {
    setRunMenuOpen(els.runPickerMenu.hidden);
  });
  document.addEventListener("click", (event) => {
    if (!els.runPicker.contains(event.target)) setRunMenuOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.runPickerMenu.hidden) {
      setRunMenuOpen(false);
      els.runPickerToggle.focus();
    }
  });

  els.search.addEventListener(
    "input",
    debounce(() => {
      state.search = els.search.value;
      state.visibleCount = PAGE_SIZE;
      renderFiltered();
    }, 150),
  );

  els.typeFilter.addEventListener("change", () => {
    state.type = els.typeFilter.value;
    state.visibleCount = PAGE_SIZE;
    renderFiltered();
  });

  els.showMore.addEventListener("click", () => {
    state.visibleCount += PAGE_SIZE;
    renderList();
  });
  els.showAll.addEventListener("click", () => {
    state.visibleCount = Infinity;
    renderList();
  });

  tryAutoLoad();
}

init();