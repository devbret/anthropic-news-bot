import { clientPoint, formatNumber } from "./dom.js";
import { hideTooltip, showTooltip } from "./tooltip.js";
import { registerViz, vizCard } from "./charts.js";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function hourLabel(hour) {
  const h = ((hour % 24) + 24) % 24;
  const base = ((h + 11) % 12) + 1;
  return `${base} ${h < 12 ? "AM" : "PM"}`;
}

export function buildRhythmHeatmap(stories) {
  const timed = stories.filter((s) => Number.isFinite(s.time));
  if (timed.length < 2) return null;

  const counts = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const s of timed) {
    const d = new Date(s.time);
    counts[(d.getDay() + 6) % 7][d.getHours()] += 1;
  }
  const maxCount = d3.max(counts, (row) => d3.max(row)) || 1;
  let busiest = { day: 0, hour: 0, count: 0 };
  counts.forEach((row, day) =>
    row.forEach((count, hour) => {
      if (count > busiest.count) busiest = { day, hour, count };
    }),
  );

  const { card, body } = vizCard("Publishing Rhythm");

  registerViz(card, body, (host, width) => {
    const margin = { top: 8, right: 8, bottom: 24, left: 40 };
    const cw = (width - margin.left - margin.right) / 24;
    const ch = Math.min(24, Math.max(14, cw));
    const height = margin.top + 7 * ch + margin.bottom;
    const opacity = d3.scaleSqrt().domain([1, maxCount]).range([0.18, 1]);

    const svg = d3
      .select(host)
      .append("svg")
      .attr("width", width)
      .attr("height", height)
      .attr("role", "img")
      .attr("tabindex", 0)
      .attr(
        "aria-label",
        `Publishing rhythm by weekday and hour. Busiest: ` +
          `${DAY_NAMES[busiest.day]} around ${hourLabel(busiest.hour)} with ` +
          `${formatNumber(busiest.count)} stories. Use arrow keys to move ` +
          "between cells.",
      );

    counts.forEach((row, day) => {
      svg
        .append("text")
        .attr("class", "viz-heat-day")
        .attr("x", margin.left - 8)
        .attr("y", margin.top + day * ch + ch / 2 + 4)
        .attr("text-anchor", "end")
        .text(DAY_NAMES[day]);
      row.forEach((count, hour) => {
        const rect = svg
          .append("rect")
          .attr("x", margin.left + hour * cw + 1)
          .attr("y", margin.top + day * ch + 1)
          .attr("width", Math.max(1, cw - 2))
          .attr("height", ch - 2)
          .attr("rx", 2);
        if (count) {
          rect
            .style("fill", "var(--accent)")
            .style("fill-opacity", opacity(count));
        } else {
          rect.style("fill", "var(--grid)").style("fill-opacity", 0.35);
        }
      });
    });

    for (const hour of [0, 6, 12, 18]) {
      svg
        .append("text")
        .attr("class", "viz-heat-hour")
        .attr("x", margin.left + hour * cw + 1)
        .attr("y", height - 8)
        .text(hourLabel(hour));
    }

    const showCellTooltip = (day, hour, clientX, clientY) => {
      const count = counts[day][hour];
      showTooltip(
        `${DAY_NAMES[day]}, ${hourLabel(hour)} - ${hourLabel(hour + 1)}`,
        [
          {
            value: formatNumber(count),
            label: count === 1 ? "story" : "stories",
          },
        ],
        clientX,
        clientY,
      );
    };

    const focusRect = svg
      .append("rect")
      .attr("class", "viz-heat-focus")
      .attr("width", Math.max(1, cw - 2))
      .attr("height", ch - 2)
      .attr("rx", 2)
      .attr("visibility", "hidden");
    let focusCell = null;

    const focusAt = (day, hour) => {
      focusCell = { day, hour };
      focusRect
        .attr("x", margin.left + hour * cw + 1)
        .attr("y", margin.top + day * ch + 1)
        .attr("visibility", "visible");
      const [cx, cy] = clientPoint(
        svg.node(),
        margin.left + hour * cw + cw / 2,
        margin.top + day * ch,
      );
      showCellTooltip(day, hour, cx, cy);
    };

    svg.on("pointermove", (event) => {
      const [mx, my] = d3.pointer(event);
      const hour = Math.floor((mx - margin.left) / cw);
      const day = Math.floor((my - margin.top) / ch);
      if (hour < 0 || hour > 23 || day < 0 || day > 6) {
        hideTooltip();
        return;
      }
      showCellTooltip(day, hour, event.clientX, event.clientY);
    });
    svg.on("pointerleave", hideTooltip);
    svg.on("keydown", (event) => {
      const steps = {
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
      };
      const step = steps[event.key];
      if (!step) return;
      event.preventDefault();
      if (!focusCell) {
        focusAt(busiest.day, busiest.hour);
        return;
      }
      focusAt(
        Math.max(0, Math.min(6, focusCell.day + step[0])),
        Math.max(0, Math.min(23, focusCell.hour + step[1])),
      );
    });
    svg.on("blur", () => {
      focusCell = null;
      focusRect.attr("visibility", "hidden");
      hideTooltip();
    });
  });

  return card;
}