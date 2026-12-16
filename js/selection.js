import { PAGE_SIZE } from "./config.js";
import { els, el, setEmptyMessage } from "./dom.js";
import {
  loadRun,
  releaseRunSlot,
  runById,
  runShortLabel,
  setPickerNote,
  syncRunsParam,
  updateRunPickerUI,
} from "./runs.js";
import { renderAll } from "./stories.js";
import { state } from "./state.js";

let selectionGen = 0;

export async function applySelection() {
  const gen = ++selectionGen;
  syncRunsParam();

  if (!state.selectedRunIds.length) {
    state.loadedRuns = [];
    state.stories = [];
    els.dashboard.hidden = true;
    els.emptyState.hidden = false;
    setEmptyMessage([
      document.createTextNode("Pick one or more runs from "),
      el("strong", "", "Choose runs"),
      document.createTextNode(" above to see their stories."),
    ]);
    return;
  }

  els.dashboard.classList.add("loading");
  const runs = state.selectedRunIds.map((id) => runById(id)).filter(Boolean);
  const settled = await Promise.allSettled(runs.map((run) => loadRun(run)));
  if (gen !== selectionGen) return;
  els.dashboard.classList.remove("loading");

  const loaded = [];
  const failed = [];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") loaded.push(result.value);
    else failed.push(runs[index]);
  });

  if (failed.length) {
    const failedIds = new Set(failed.map((run) => run.run_id));
    state.selectedRunIds = state.selectedRunIds.filter(
      (id) => !failedIds.has(id),
    );
    for (const id of failedIds) releaseRunSlot(id);
    updateRunPickerUI();
    setPickerNote(
      `Could not load: ${failed.map((run) => runShortLabel(run)).join(", ")}`,
    );
    syncRunsParam();
  }

  if (!loaded.length) {
    els.dashboard.hidden = true;
    els.emptyState.hidden = false;
    setEmptyMessage([
      document.createTextNode("None of the selected runs could be loaded."),
    ]);
    return;
  }

  state.loadedRuns = loaded;
  state.stories = loaded.flatMap((entry) => entry.stories);
  state.visibleCount = PAGE_SIZE;

  els.emptyState.hidden = true;
  els.dashboard.hidden = false;
  renderAll();
}