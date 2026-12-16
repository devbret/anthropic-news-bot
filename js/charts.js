import { state } from "./state.js";
import { el, els, formatNumber } from "./dom.js";
import { hideTooltip } from "./tooltip.js";
import {
  loadRunLog,
  logCache,
  logResults,
  runColorVar,
  runShortLabel,
} from "./runs.js";
import { buildCumulativeChart } from "./cumulative.js";
import {
  buildHotRateChart,
  buildKeywordChart,
  buildTopSourcesChart,
} from "./bars.js";
import { buildRhythmHeatmap } from "./rhythm.js";
import { buildStoryTimeline } from "./timeline.js";
import { buildVolumeChart } from "./volume.js";
import { buildWordCloudChart } from "./wordcloud.js";

const VIZ_MIN_WIDTH = 120;

export const chartsState = { stale: true };

const chartDrawers = new Map();
const chartObserver =
  "ResizeObserver" in window
    ? new ResizeObserver((entries) => {
        for (const entry of entries) {
          const rec = chartDrawers.get(entry.target);
          if (!rec) continue;
          const width = Math.floor(entry.contentRect.width);
          if (width < VIZ_MIN_WIDTH || Math.abs(width - rec.width) < 2) {
            continue;
          }
          rec.width = width;
          if (!rec.raf) {
            rec.raf = requestAnimationFrame(() => {
              rec.raf = 0;
              rec.draw(rec.width);
            });
          }
        }
      })
    : null;

export function clearCharts() {
  for (const rec of chartDrawers.values()) {
    if (rec.raf) cancelAnimationFrame(rec.raf);
  }
  chartDrawers.clear();
  if (chartObserver) chartObserver.disconnect();
  hideTooltip();
}

export function vizCard(title) {
  const card = el("section", "chart-card");
  card.appendChild(el("h3", "chart-title", title));
  const body = el("div", "viz");
  card.appendChild(body);
  return { card, body };
}

export function registerViz(card, body, draw) {
  const rec = {
    width: 0,
    raf: 0,
    draw(width) {
      body.textContent = "";
      draw(body, width);
    },
  };
  chartDrawers.set(card, rec);
  if (chartObserver) chartObserver.observe(card);
  const width = Math.floor(body.clientWidth);
  if (width >= VIZ_MIN_WIDTH) {
    rec.width = width;
    rec.draw(width);
  }
}

export function appendChartTable(card, headers, rows) {
  const details = el("details", "chart-table");
  details.appendChild(el("summary", "", "View as table"));
  const scroll = el("div", "table-scroll");
  const table = el("table", "data-table");
  const thead = el("thead");
  const headRow = el("tr");
  for (const h of headers) {
    headRow.appendChild(el("th", h.num ? "num" : "", h.label));
  }
  thead.appendChild(headRow);
  table.appendChild(thead);
  const tbody = el("tbody");
  for (const row of rows) {
    const tr = el("tr");
    row.forEach((value, i) => {
      tr.appendChild(
        el("td", headers[i] && headers[i].num ? "num" : "", String(value)),
      );
    });
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  scroll.appendChild(table);
  details.appendChild(scroll);
  card.appendChild(details);
}

export function drawYAxisGrid(svg, scale, { left, right, ticks = 4 }) {
  const axis = d3
    .axisLeft(scale)
    .tickSize(-(right - left))
    .tickPadding(8)
    .tickFormat(formatNumber);
  axis.tickValues(scale.ticks(ticks).filter(Number.isInteger));
  const g = svg
    .append("g")
    .attr("class", "viz-axis")
    .attr("transform", `translate(${left},0)`)
    .call(axis);
  g.select(".domain").remove();
  return g;
}

export function drawXAxis(svg, scale, { y, ticks }) {
  const axis = d3.axisBottom(scale).tickSize(0).tickPadding(8);
  if (ticks != null) axis.ticks(ticks);
  const g = svg
    .append("g")
    .attr("class", "viz-axis")
    .attr("transform", `translate(0,${y})`)
    .call(axis);
  g.select(".domain").remove();
  return g;
}

export function makeLegend(runsInPlay, extraItems = []) {
  const legend = el("div", "chart-legend");
  if (runsInPlay && runsInPlay.length > 1) {
    for (const entry of runsInPlay) {
      const item = el("span", "legend-item");
      const swatch = el("span", "legend-swatch");
      swatch.style.background = runColorVar(entry.run.run_id);
      item.appendChild(swatch);
      item.appendChild(el("span", "", runShortLabel(entry.run)));
      legend.appendChild(item);
    }
  }
  for (const extra of extraItems) legend.appendChild(extra);
  return legend.childNodes.length ? legend : null;
}

export function buildRunLegend(card, body, runsInPlay, extraItems = []) {
  const legend = makeLegend(runsInPlay, extraItems);
  if (legend) card.insertBefore(legend, body);
}

export function swatchLegendItem(label, color) {
  const item = el("span", "legend-item");
  const swatch = el("span", "legend-swatch");
  swatch.style.background = color;
  item.appendChild(swatch);
  item.appendChild(el("span", "", label));
  return item;
}

export function markLegendItem(label, size, opacity) {
  const item = el("span", "legend-item");
  const swatch = el("span", "legend-swatch legend-dot");
  swatch.style.width = `${size}px`;
  swatch.style.height = `${size}px`;
  swatch.style.background = "var(--ink-2)";
  swatch.style.opacity = String(opacity);
  item.appendChild(swatch);
  item.appendChild(el("span", "", label));
  return item;
}

let chartsGen = 0;

export function renderCharts(retryFailedLogs = true) {
  const gen = ++chartsGen;
  chartsState.stale = false;
  clearCharts();
  els.charts.textContent = "";

  if (retryFailedLogs) {
    for (const entry of state.loadedRuns) {
      const id = entry.run.run_id;
      if (logResults.get(id) === null && !logCache.has(id)) {
        logResults.delete(id);
      }
    }
  }

  const stories = state.filtered;
  const wide = [];
  const half = [];

  const timeline = buildStoryTimeline(stories);
  if (timeline) wide.push(timeline);
  const volume = buildVolumeChart(stories);
  if (volume) wide.push(volume);
  const cumulative = buildCumulativeChart(stories);
  if (cumulative) wide.push(cumulative);

  const rhythm = buildRhythmHeatmap(stories);
  if (rhythm) half.push(rhythm);
  const hotRate = buildHotRateChart(stories);
  if (hotRate) half.push(hotRate);
  const sources = buildTopSourcesChart(stories);
  if (sources) half.push(sources);

  const keywords = buildKeywordChart();
  if (keywords && keywords.pending) {
    const placeholder = el("section", "chart-card");
    placeholder.appendChild(
      el("h3", "chart-title", "Articles Per Search Keyword"),
    );
    placeholder.appendChild(el("p", "chart-note", "Loading search logs..."));
    half.push(placeholder);
    const runs = state.loadedRuns.map((entry) => entry.run);
    Promise.allSettled(runs.map((run) => loadRunLog(run))).then(() => {
      if (gen !== chartsGen) return;
      if (state.tab === "analytics") renderCharts(false);
      else chartsState.stale = true;
    });
  } else if (keywords) {
    half.push(keywords);
  }

  const cloud = buildWordCloudChart(stories);

  for (const card of half) card.classList.add("chart-card--half");
  for (const card of [...wide, ...half]) els.charts.appendChild(card);
  if (cloud) els.charts.appendChild(cloud);

  if (!els.charts.childNodes.length) {
    els.charts.appendChild(
      el(
        "p",
        "empty-list",
        stories.length
          ? "The matching stories have no publish times to plot."
          : "No stories match the current filters.",
      ),
    );
  }
}