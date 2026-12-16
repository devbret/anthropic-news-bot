import { els } from "./dom.js";
import { hideTooltip } from "./tooltip.js";
import { chartsState, renderCharts } from "./charts.js";
import { state } from "./state.js";

function syncTabParam() {
  const params = new URLSearchParams(window.location.search);
  if (state.tab === "analytics") params.set("tab", "analytics");
  else params.delete("tab");
  const query = params.toString();
  try {
    history.replaceState(
      null,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}`,
    );
  } catch {}
}

export function setTab(name) {
  state.tab = name;
  for (const tab of els.tabs) {
    const selected = tab.dataset.tab === name;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  els.panelResults.hidden = name !== "results";
  els.panelAnalytics.hidden = name !== "analytics";
  syncTabParam();
  hideTooltip();
  if (name === "analytics" && chartsState.stale) renderCharts();
}