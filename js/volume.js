import { clientPoint, formatDayTime, formatNumber } from "./dom.js";
import { runColorValue, runColorVar, runShortLabel } from "./runs.js";
import { hideTooltip, showTooltip } from "./tooltip.js";
import {
  appendChartTable,
  buildRunLegend,
  drawXAxis,
  drawYAxisGrid,
  registerViz,
  vizCard,
} from "./charts.js";
import { state } from "./state.js";

function roundedTopBarPath(x, y, w, h, radius) {
  const r = Math.max(0, Math.min(radius, w / 2, h));
  return (
    `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} ` +
    `L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`
  );
}

export function buildVolumeChart(stories) {
  const timed = stories.filter((s) => Number.isFinite(s.time));
  if (timed.length < 2) return null;

  const runsInPlay = state.loadedRuns.filter((entry) =>
    timed.some((s) => s.runId === entry.run.run_id),
  );

  const { card, body } = vizCard("Story Volume Over Time");
  buildRunLegend(card, body, runsInPlay);

  registerViz(card, body, (host, width) => {
    const height = 220;
    const margin = { top: 12, right: 16, bottom: 30, left: 40 };
    const x = d3
      .scaleTime()
      .domain(d3.extent(timed, (s) => s.time))
      .range([margin.left, width - margin.right])
      .nice();

    const bucketCount = Math.max(6, Math.min(24, Math.floor(width / 56)));
    const bins = d3
      .bin()
      .value((s) => s.time)
      .domain(x.domain())
      .thresholds(x.ticks(bucketCount))(timed);

    const counted = bins.map((bin) => {
      const counts = new Map();
      for (const s of bin) {
        counts.set(s.runId, (counts.get(s.runId) || 0) + 1);
      }
      return { bin, counts, total: bin.length };
    });

    const maxTotal = d3.max(counted, (b) => b.total) || 1;
    const y = d3
      .scaleLinear()
      .domain([0, maxTotal])
      .nice()
      .range([height - margin.bottom, margin.top]);

    const svg = d3
      .select(host)
      .append("svg")
      .attr("width", width)
      .attr("height", height)
      .attr("role", "img")
      .attr(
        "aria-label",
        `Story volume over time: ${formatNumber(timed.length)} stories ` +
          `bucketed into ${counted.length} intervals. Details in the table view.`,
      );

    drawYAxisGrid(svg, y, { left: margin.left, right: width - margin.right });
    drawXAxis(svg, x, {
      y: height - margin.bottom,
      ticks: Math.max(3, Math.min(8, Math.floor(width / 110))),
    });
    svg
      .append("line")
      .attr("class", "viz-baseline")
      .attr("x1", margin.left)
      .attr("x2", width - margin.right)
      .attr("y1", y(0))
      .attr("y2", y(0));

    const GAP = 2;
    for (const bucket of counted) {
      if (!bucket.total) continue;
      const x0 = x(bucket.bin.x0);
      const x1 = x(bucket.bin.x1);
      const barWidth = Math.min(24, Math.max(3, x1 - x0 - 4));
      const barX = x0 + (x1 - x0 - barWidth) / 2;

      const group = svg.append("g").attr("class", "viz-col");
      const segments = runsInPlay
        .map((entry) => ({
          runId: entry.run.run_id,
          count: bucket.counts.get(entry.run.run_id) || 0,
        }))
        .filter((seg) => seg.count > 0);

      let cum = 0;
      segments.forEach((seg, idx) => {
        const yBottom = y(cum) - (idx > 0 ? GAP : 0);
        cum += seg.count;
        const yTop = y(cum);
        const h = Math.max(1, yBottom - yTop);
        const isTop = idx === segments.length - 1;
        if (isTop) {
          group
            .append("path")
            .attr("class", "viz-mark")
            .attr("d", roundedTopBarPath(barX, yTop, barWidth, h, 4))
            .style("fill", runColorVar(seg.runId));
        } else {
          group
            .append("rect")
            .attr("class", "viz-mark")
            .attr("x", barX)
            .attr("y", yTop)
            .attr("width", barWidth)
            .attr("height", h)
            .style("fill", runColorVar(seg.runId));
        }
      });

      const hit = group
        .append("rect")
        .attr("class", "viz-hit")
        .attr("x", x0)
        .attr("y", margin.top)
        .attr("width", Math.max(1, x1 - x0))
        .attr("height", height - margin.top - margin.bottom)
        .attr("tabindex", 0)
        .attr(
          "aria-label",
          `${formatDayTime(bucket.bin.x0)}: ${formatNumber(bucket.total)} stories`,
        );

      const showBucketTooltip = (cx, cy) => {
        const rows = runsInPlay.map((entry) => ({
          value: formatNumber(bucket.counts.get(entry.run.run_id) || 0),
          label: runShortLabel(entry.run),
          color: runColorValue(entry.run.run_id),
        }));
        if (runsInPlay.length > 1) {
          rows.push({ value: formatNumber(bucket.total), label: "total" });
        }
        showTooltip(
          `${formatDayTime(bucket.bin.x0)} - ${formatDayTime(bucket.bin.x1)}`,
          rows,
          cx,
          cy,
        );
      };

      hit.on("pointermove", (event) => {
        group.style("filter", "brightness(1.08)");
        showBucketTooltip(event.clientX, event.clientY);
      });
      hit.on("pointerleave", () => {
        group.style("filter", null);
        hideTooltip();
      });
      hit.on("focus", () => {
        group.style("filter", "brightness(1.08)");
        const [cx, cy] = clientPoint(
          svg.node(),
          barX + barWidth / 2,
          y(bucket.total),
        );
        showBucketTooltip(cx, cy);
      });
      hit.on("blur", () => {
        group.style("filter", null);
        hideTooltip();
      });
    }
  });

  const xTable = d3
    .scaleTime()
    .domain(d3.extent(timed, (s) => s.time))
    .nice();
  const tableBins = d3
    .bin()
    .value((s) => s.time)
    .domain(xTable.domain())
    .thresholds(xTable.ticks(12))(timed);
  appendChartTable(
    card,
    [{ label: "Interval" }, { label: "Total", num: true }],
    tableBins
      .filter((bin) => bin.length)
      .map((bin) => [
        `${formatDayTime(bin.x0)} - ${formatDayTime(bin.x1)}`,
        formatNumber(bin.length),
      ]),
  );

  return card;
}