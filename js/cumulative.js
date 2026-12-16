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

function resolveLabelYs(entries, minGap, top, bottom) {
  const sorted = [...entries].sort((a, b) => a.y - b.y);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].y - sorted[i - 1].y < minGap) {
      sorted[i].y = sorted[i - 1].y + minGap;
    }
  }
  const overflow = sorted.length ? sorted[sorted.length - 1].y - bottom : 0;
  if (overflow > 0) {
    for (const entry of sorted) entry.y -= overflow;
  }
  for (const entry of sorted) entry.y = Math.max(top, entry.y);
}

export function buildCumulativeChart(stories) {
  const seriesData = state.loadedRuns
    .map((entry) => ({
      run: entry.run,
      times: stories
        .filter((s) => s.runId === entry.run.run_id && Number.isFinite(s.time))
        .map((s) => s.time)
        .sort((a, b) => a - b),
    }))
    .filter((set) => set.times.length);
  if (!seriesData.length) return null;

  const tMin = Math.min(...seriesData.map((s) => s.times[0]));
  const tMax = Math.max(...seriesData.map((s) => s.times[s.times.length - 1]));
  if (tMin === tMax) return null;
  const maxCount = Math.max(...seriesData.map((s) => s.times.length));

  const { card, body } = vizCard("Cumulative Stories By Publish Time");
  buildRunLegend(card, body, seriesData);

  registerViz(card, body, (host, width) => {
    const height = 240;
    const margin = { top: 16, right: 60, bottom: 30, left: 40 };
    const x = d3
      .scaleTime()
      .domain([tMin, tMax])
      .range([margin.left, width - margin.right]);
    const y = d3
      .scaleLinear()
      .domain([0, maxCount])
      .nice()
      .range([height - margin.bottom, margin.top]);

    const svg = d3
      .select(host)
      .append("svg")
      .attr("width", width)
      .attr("height", height)
      .attr("role", "img")
      .attr("tabindex", 0)
      .attr(
        "aria-label",
        `Cumulative stories by publish time across ${seriesData.length} ` +
          `${seriesData.length === 1 ? "run" : "runs"}, up to ` +
          `${formatNumber(maxCount)} stories. Use arrow keys to step through time.`,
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

    const gen = d3
      .line()
      .x((p) => x(p.t))
      .y((p) => y(p.c))
      .curve(d3.curveStepAfter);
    for (const set of seriesData) {
      const points = [
        { t: tMin, c: 0 },
        ...set.times.map((t, i) => ({ t, c: i + 1 })),
        { t: tMax, c: set.times.length },
      ];
      svg
        .append("path")
        .attr("class", "viz-line")
        .style("stroke", runColorVar(set.run.run_id))
        .attr("d", gen(points));
    }

    const labels = seriesData.map((set) => ({
      set,
      y: y(set.times.length),
    }));
    resolveLabelYs(labels, 14, margin.top + 6, height - margin.bottom - 4);
    for (const label of labels) {
      const dotY = y(label.set.times.length);
      svg
        .append("circle")
        .attr("class", "viz-dot")
        .attr("cx", x(tMax))
        .attr("cy", dotY)
        .attr("r", 4)
        .style("fill", runColorVar(label.set.run.run_id));
      if (Math.abs(label.y - dotY) > 6) {
        svg
          .append("line")
          .attr("class", "viz-leader")
          .attr("x1", x(tMax) + 5)
          .attr("y1", dotY)
          .attr("x2", x(tMax) + 8)
          .attr("y2", label.y);
      }
      svg
        .append("text")
        .attr("class", "viz-end-label")
        .attr("x", x(tMax) + 8)
        .attr("y", label.y + 4)
        .text(formatNumber(label.set.times.length));
    }

    const crosshair = svg
      .append("line")
      .attr("class", "viz-crosshair")
      .attr("y1", margin.top)
      .attr("y2", height - margin.bottom)
      .attr("visibility", "hidden");
    const hoverDots = seriesData.map((set) =>
      svg
        .append("circle")
        .attr("class", "viz-dot")
        .attr("r", 4)
        .style("fill", runColorVar(set.run.run_id))
        .attr("visibility", "hidden"),
    );

    const unionTimes = [
      ...new Set(seriesData.flatMap((set) => set.times)),
    ].sort((a, b) => a - b);
    const bisectUnion = d3.bisector((t) => t).center;
    let focusIndex = -1;

    const showAt = (index, clientX, clientY) => {
      const t = unionTimes[index];
      if (t == null) return;
      const px = x(t);
      crosshair.attr("x1", px).attr("x2", px).attr("visibility", "visible");
      const rows = seriesData.map((set, i) => {
        const cum = d3.bisectRight(set.times, t);
        hoverDots[i]
          .attr("cx", px)
          .attr("cy", y(cum))
          .attr("visibility", "visible");
        return {
          value: formatNumber(cum),
          label: runShortLabel(set.run),
          color: runColorValue(set.run.run_id),
        };
      });
      showTooltip(formatDayTime(t), rows, clientX, clientY);
    };
    const hideHover = () => {
      crosshair.attr("visibility", "hidden");
      for (const dot of hoverDots) dot.attr("visibility", "hidden");
      hideTooltip();
    };

    svg.on("pointermove", (event) => {
      const [mx] = d3.pointer(event);
      focusIndex = bisectUnion(unionTimes, x.invert(mx).getTime());
      showAt(focusIndex, event.clientX, event.clientY);
    });
    svg.on("pointerleave", hideHover);
    svg.on("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      const from =
        focusIndex < 0 ? (step > 0 ? -1 : unionTimes.length) : focusIndex;
      focusIndex = Math.max(0, Math.min(unionTimes.length - 1, from + step));
      const [cx, cy] = clientPoint(
        svg.node(),
        x(unionTimes[focusIndex]),
        margin.top + 10,
      );
      showAt(focusIndex, cx, cy);
    });
    svg.on("blur", () => {
      focusIndex = -1;
      hideHover();
    });
  });

  const tickTimes = d3.scaleTime().domain([tMin, tMax]).ticks(8);
  appendChartTable(
    card,
    [{ label: "By" }, { label: "Total", num: true }],
    tickTimes.map((tick) => [
      formatDayTime(tick.getTime()),
      formatNumber(
        seriesData.reduce(
          (sum, set) => sum + d3.bisectRight(set.times, tick.getTime()),
          0,
        ),
      ),
    ]),
  );

  return card;
}