import { clientPoint, el, formatDayTime, formatNumber, safeHref } from "./dom.js";
import { runColorVar, runColorValue, runLabel } from "./runs.js";
import { hideTooltip, showTooltip } from "./tooltip.js";
import {
  buildRunLegend,
  drawXAxis,
  markLegendItem,
  registerViz,
  vizCard,
} from "./charts.js";
import { state } from "./state.js";

export function buildStoryTimeline(stories) {
  const lanes = state.loadedRuns
    .map((entry) => ({
      run: entry.run,
      events: stories
        .filter((s) => s.runId === entry.run.run_id && Number.isFinite(s.time))
        .sort((a, b) => a.time - b.time),
    }))
    .filter((lane) => lane.events.length);

  if (!lanes.length) return null;

  const noTime = stories.filter((s) => !Number.isFinite(s.time)).length;
  const allTimes = lanes.flatMap((lane) => lane.events.map((e) => e.time));
  let tMin = Math.min(...allTimes);
  let tMax = Math.max(...allTimes);
  if (tMin === tMax) {
    tMin -= 30 * 60 * 1000;
    tMax += 30 * 60 * 1000;
  }

  const { card, body } = vizCard("Story Timeline");
  buildRunLegend(card, body, lanes, [
    markLegendItem("Super-hot story", 12, 1),
    markLegendItem("Story", 8, 0.5),
  ]);

  const LANE_HEIGHT = 72;
  const LEVEL_STEP = 11;
  const MAX_LEVELS = 4;

  registerViz(card, body, (host, width) => {
    const margin = { top: 8, right: 16, bottom: 30, left: 16 };
    const height = margin.top + lanes.length * LANE_HEIGHT + margin.bottom;
    const x = d3
      .scaleTime()
      .domain([tMin, tMax])
      .range([margin.left, width - margin.right])
      .nice();

    const hotTotal = stories.filter(
      (s) => s.hot && Number.isFinite(s.time),
    ).length;
    const svg = d3
      .select(host)
      .append("svg")
      .attr("width", width)
      .attr("height", height)
      .attr("role", "img")
      .attr("tabindex", 0)
      .attr(
        "aria-label",
        `Story timeline: ${formatNumber(allTimes.length)} stories across ` +
          `${lanes.length} ${lanes.length === 1 ? "run" : "runs"}, ` +
          `${formatNumber(hotTotal)} super-hot. ` +
          "Use arrow keys to step through stories; Enter opens the article.",
      );

    lanes.forEach((lane, i) => {
      const laneTop = margin.top + i * LANE_HEIGHT;
      if (i > 0) {
        svg
          .append("line")
          .attr("class", "viz-lane-line")
          .attr("x1", margin.left)
          .attr("x2", width - margin.right)
          .attr("y1", laneTop)
          .attr("y2", laneTop);
      }
      svg
        .append("text")
        .attr("class", "viz-lane-label")
        .attr("x", margin.left)
        .attr("y", laneTop + 14)
        .text(runLabel(lane.run));
    });

    drawXAxis(svg, x, {
      y: height - margin.bottom,
      ticks: Math.max(3, Math.min(8, Math.floor(width / 110))),
    });
    svg
      .append("line")
      .attr("class", "viz-baseline")
      .attr("x1", margin.left)
      .attr("x2", width - margin.right)
      .attr("y1", height - margin.bottom)
      .attr("y2", height - margin.bottom);

    const placed = [];
    lanes.forEach((lane, i) => {
      const laneBottom = margin.top + (i + 1) * LANE_HEIGHT - 12;
      const lastX = new Array(MAX_LEVELS).fill(-Infinity);
      for (const event of lane.events) {
        const px = x(event.time);
        let level = lastX.findIndex((last) => px - last >= 10);
        if (level === -1) {
          level = lastX.indexOf(Math.min(...lastX));
        }
        lastX[level] = px;
        placed.push({
          story: event,
          x: px,
          y: laneBottom - level * LEVEL_STEP,
        });
      }
    });

    placed.sort((a, b) => (a.story.hot ? 1 : 0) - (b.story.hot ? 1 : 0));
    const dots = svg
      .selectAll(".viz-story-dot")
      .data(placed)
      .join("circle")
      .attr("class", (d) => `viz-story-dot${d.story.hot ? " is-hot" : ""}`)
      .attr("cx", (d) => d.x)
      .attr("cy", (d) => d.y)
      .attr("r", (d) => (d.story.hot ? 6 : 4))
      .style("fill", (d) => runColorVar(d.story.runId));

    const delaunay = d3.Delaunay.from(
      placed,
      (d) => d.x,
      (d) => d.y,
    );
    const byTime = [...placed].sort((a, b) => a.story.time - b.story.time);
    const indexInByTime = new Map(byTime.map((d, i) => [d, i]));
    let focus = null;

    const setFocus = (point) => {
      focus = point;
      dots.classed("is-focus", (d) => d === point);
    };

    const tooltipFor = (point, cx, cy) => {
      const s = point.story;
      const rows = [
        {
          value: formatDayTime(s.time),
          label: s.runLabel,
          color: runColorValue(s.runId),
        },
        { value: s.source, label: "source" },
      ];
      const subParts = [];
      if (s.hot) subParts.push("Super-hot story");
      if (safeHref(s.url)) subParts.push("Click or press Enter to open");
      showTooltip(s.title, rows, cx, cy, subParts.join(" | "));
    };

    const findAt = (mx, my) => {
      if (!placed.length) return null;
      const i = delaunay.find(mx, my);
      const point = placed[i];
      const dist = Math.hypot(point.x - mx, point.y - my);
      return dist <= 28 ? point : null;
    };

    svg.on("pointermove", (event) => {
      const [mx, my] = d3.pointer(event);
      const point = findAt(mx, my);
      setFocus(point);
      svg.style("cursor", point ? "pointer" : null);
      if (point) tooltipFor(point, event.clientX, event.clientY);
      else hideTooltip();
    });
    svg.on("pointerleave", () => {
      setFocus(null);
      hideTooltip();
    });
    svg.on("click", (event) => {
      const [mx, my] = d3.pointer(event);
      const point = findAt(mx, my);
      const href = point && safeHref(point.story.url);
      if (href) window.open(href, "_blank", "noopener");
    });
    svg.on("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        const href = focus && safeHref(focus.story.url);
        if (href) {
          event.preventDefault();
          window.open(href, "_blank", "noopener");
        }
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      const from = focus
        ? indexInByTime.get(focus)
        : step > 0
          ? -1
          : byTime.length;
      const next = Math.max(0, Math.min(byTime.length - 1, from + step));
      const point = byTime[next];
      setFocus(point);
      const [cx, cy] = clientPoint(svg.node(), point.x, point.y);
      tooltipFor(point, cx, cy);
    });
    svg.on("blur", () => {
      setFocus(null);
      hideTooltip();
    });
  });

  if (noTime) {
    card.appendChild(
      el(
        "p",
        "chart-note",
        `${formatNumber(noTime)} ${noTime === 1 ? "story has" : "stories have"} ` +
          "no publish time and appear only in the list below.",
      ),
    );
  }

  return card;
}