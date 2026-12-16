import { cssVarValue, el, formatNumber } from "./dom.js";
import {
  logResults,
  runColorVar,
  runColorValue,
  runLabel,
  runShortLabel,
} from "./runs.js";
import { hideTooltip, showTooltip } from "./tooltip.js";
import { appendChartTable, makeLegend, swatchLegendItem } from "./charts.js";
import { state } from "./state.js";

function buildBarRowsCard(opts) {
  const card = el("section", "chart-card");
  card.appendChild(el("h3", "chart-title", opts.title));
  const legend = makeLegend(opts.legendRuns, opts.extraLegend || []);
  if (legend) card.appendChild(legend);

  const rowsWrap = el("div", "chart-rows");
  const max = Math.max(
    ...opts.rows.map((row) =>
      row.segments.reduce((sum, seg) => sum + seg.value, 0),
    ),
    1,
  );

  for (const row of opts.rows) {
    const rowEl = el("div", "bar-row");
    rowEl.tabIndex = 0;
    rowEl.setAttribute("role", "img");
    rowEl.setAttribute("aria-label", row.aria);

    const label = el("span", "bar-label", row.label);
    label.title = row.label;
    rowEl.appendChild(label);

    const track = el("span", "bar-track");
    const segments = row.segments.filter((seg) => seg.value > 0);
    segments.forEach((seg, i) => {
      const segEl = el(
        "span",
        `bar-seg${i === segments.length - 1 ? " seg-end" : ""}`,
      );
      segEl.style.width = `${(seg.value / max) * 100}%`;
      segEl.style.background = seg.color;
      track.appendChild(segEl);
    });
    rowEl.appendChild(track);
    rowEl.appendChild(el("span", "bar-value", row.totalLabel));

    rowEl.addEventListener("pointermove", (event) =>
      showTooltip(
        row.tooltipTitle,
        row.tooltipRows,
        event.clientX,
        event.clientY,
        row.tooltipSub,
      ),
    );
    rowEl.addEventListener("pointerleave", hideTooltip);
    rowEl.addEventListener("focus", () => {
      const rect = rowEl.getBoundingClientRect();
      showTooltip(
        row.tooltipTitle,
        row.tooltipRows,
        rect.left + rect.width / 2,
        rect.top,
        row.tooltipSub,
      );
    });
    rowEl.addEventListener("blur", hideTooltip);

    rowsWrap.appendChild(rowEl);
  }
  card.appendChild(rowsWrap);

  if (opts.note) card.appendChild(el("p", "chart-note", opts.note));
  if (opts.tableHeaders) {
    appendChartTable(card, opts.tableHeaders, opts.tableRows);
  }
  return card;
}

function perRunTooltipRows(perRun, runsInPlay, total) {
  const rows = runsInPlay.map((entry) => ({
    value: formatNumber(perRun.get(entry.run.run_id) || 0),
    label: runShortLabel(entry.run),
    color: runColorValue(entry.run.run_id),
  }));
  if (runsInPlay.length > 1) {
    rows.push({ value: formatNumber(total), label: "total" });
  }
  return rows;
}

export function buildTopSourcesChart(stories) {
  if (!stories.length) return null;
  const runsInPlay = state.loadedRuns.filter((entry) =>
    stories.some((s) => s.runId === entry.run.run_id),
  );

  const bySource = new Map();
  for (const s of stories) {
    if (!bySource.has(s.source)) {
      bySource.set(s.source, { source: s.source, perRun: new Map(), total: 0 });
    }
    const item = bySource.get(s.source);
    item.perRun.set(s.runId, (item.perRun.get(s.runId) || 0) + 1);
    item.total += 1;
  }

  const all = [...bySource.values()].sort((a, b) => b.total - a.total);
  const top = all.slice(0, 10);

  return buildBarRowsCard({
    title: "Top Sources",
    legendRuns: runsInPlay,
    rows: top.map((item) => ({
      label: item.source,
      segments: runsInPlay.map((entry) => ({
        color: runColorVar(entry.run.run_id),
        value: item.perRun.get(entry.run.run_id) || 0,
      })),
      totalLabel: formatNumber(item.total),
      tooltipTitle: item.source,
      tooltipRows: perRunTooltipRows(item.perRun, runsInPlay, item.total),
      aria: `${item.source}: ${formatNumber(item.total)} stories`,
    })),
    tableHeaders: [{ label: "Source" }, { label: "Total", num: true }],
    tableRows: all.map((item) => [item.source, formatNumber(item.total)]),
  });
}

export function buildHotRateChart(stories) {
  const rows = state.loadedRuns
    .map((entry) => {
      const own = stories.filter((s) => s.runId === entry.run.run_id);
      const hot = own.filter((s) => s.hot).length;
      return { run: entry.run, hot, rest: own.length - hot, total: own.length };
    })
    .filter((row) => row.total > 0);
  if (!rows.length) return null;

  return buildBarRowsCard({
    title: "Super-Hot Share By Run",
    extraLegend: [
      swatchLegendItem("Super-hot", "var(--gradient-hot)"),
      swatchLegendItem("Other stories", "var(--series-muted)"),
    ],
    rows: rows.map((row) => {
      const pct = Math.round((row.hot / row.total) * 100);
      return {
        label: runLabel(row.run),
        segments: [
          { color: "var(--gradient-hot)", value: row.hot },
          { color: "var(--series-muted)", value: row.rest },
        ],
        totalLabel: `${formatNumber(row.hot)}/${formatNumber(row.total)} | ${pct}%`,
        tooltipTitle: runLabel(row.run),
        tooltipRows: [
          {
            value: formatNumber(row.hot),
            label: "super-hot",
            color: cssVarValue("--gradient-hot"),
          },
          {
            value: formatNumber(row.rest),
            label: "other stories",
            color: cssVarValue("--series-muted"),
          },
          { value: `${pct}%`, label: "super-hot share" },
        ],
        aria:
          `${runLabel(row.run)}: ${formatNumber(row.hot)} of ` +
          `${formatNumber(row.total)} stories super-hot (${pct}%)`,
      };
    }),
    tableHeaders: [
      { label: "Run" },
      { label: "Super-hot", num: true },
      { label: "Other", num: true },
      { label: "Share", num: true },
    ],
    tableRows: rows.map((row) => [
      runLabel(row.run),
      formatNumber(row.hot),
      formatNumber(row.rest),
      `${Math.round((row.hot / row.total) * 100)}%`,
    ]),
  });
}

export function buildKeywordChart() {
  const entries = state.loadedRuns;
  if (!entries.length) return null;
  if (entries.some((e) => !logResults.has(e.run.run_id))) {
    return { pending: true };
  }

  const withStats = entries.filter((e) =>
    Array.isArray(logResults.get(e.run.run_id)),
  );
  const title = "Articles Per Search Keyword";
  if (!withStats.length) {
    const card = el("section", "chart-card");
    card.appendChild(el("h3", "chart-title", title));
    card.appendChild(
      el(
        "p",
        "chart-note",
        "The search logs for the selected runs could not be loaded.",
      ),
    );
    return card;
  }

  const agg = new Map();
  for (const entry of withStats) {
    for (const s of logResults.get(entry.run.run_id)) {
      if (!agg.has(s.keyword)) {
        agg.set(s.keyword, {
          keyword: s.keyword,
          perRun: new Map(),
          total: 0,
        });
      }
      const item = agg.get(s.keyword);
      item.perRun.set(
        entry.run.run_id,
        (item.perRun.get(entry.run.run_id) || 0) + s.articleCount,
      );
      item.total += s.articleCount;
    }
  }

  const all = [...agg.values()].sort((a, b) => b.total - a.total);
  if (!all.length) return null;
  const top = all.slice(0, 12);

  return buildBarRowsCard({
    title,
    legendRuns: withStats,
    rows: top.map((item) => ({
      label: item.keyword,
      segments: withStats.map((entry) => ({
        color: runColorVar(entry.run.run_id),
        value: item.perRun.get(entry.run.run_id) || 0,
      })),
      totalLabel: formatNumber(item.total),
      tooltipTitle: item.keyword,
      tooltipRows: perRunTooltipRows(item.perRun, withStats, item.total),
      aria: `${item.keyword}: ${formatNumber(item.total)} articles`,
    })),
    tableHeaders: [{ label: "Keyword" }, { label: "Total", num: true }],
    tableRows: all.map((item) => [item.keyword, formatNumber(item.total)]),
  });
}