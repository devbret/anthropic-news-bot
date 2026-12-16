import { PAGE_SIZE } from "./config.js";
import { els, formatNumber } from "./dom.js";
import { hideTooltip, showTooltip } from "./tooltip.js";
import { appendChartTable, registerViz, vizCard } from "./charts.js";
import { setTab } from "./tabs.js";
import { renderFiltered } from "./stories.js";
import { state } from "./state.js";

const STOPWORDS = new Set(
  (
    "the a an and or but nor for yet so of in on at to from by with without " +
    "about into over after before between during under above across against " +
    "as is are was were be been being am do does did done doing have has had " +
    "having will would shall should may might must can could this that these " +
    "those it its they them their theirs he him his she her hers you your " +
    "yours we us our ours i me my mine who whom whose which what when where " +
    "why how not no nor only own same than too very just also more most other " +
    "some such all any both each few once here there then now out up down off " +
    "again further if while because until unless says said say new news report " +
    "reports reported according amid among via per like get gets got make " +
    "makes made take takes took year years month months week weeks day days " +
    "today yesterday tomorrow first last next one two three latest breaking " +
    "update live top best big chars monday tuesday wednesday thursday friday " +
    "saturday sunday january february march april may june july august " +
    "september october november december"
  ).split(/\s+/),
);

const CLOUD_FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function computeTopTerms(stories, limit) {
  const counts = new Map();
  for (const s of stories) {
    const text = `${s.title} ${s.story}`.toLowerCase();
    const seen = new Set();
    for (const match of text.matchAll(/[a-z][a-z'\u2019-]{2,}/g)) {
      const word = match[0].replace(/^['\u2019-]+|['\u2019-]+$/g, "");
      if (word.length < 3 || STOPWORDS.has(word) || seen.has(word)) continue;
      seen.add(word);
      counts.set(word, (counts.get(word) || 0) + 1);
    }
  }
  const minCount = stories.length >= 10 ? 2 : 1;
  const candidates = [...counts.entries()]
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term]) => term);

  const haystacks = stories.map((s) =>
    `${s.title} ${s.source} ${s.story}`.toLowerCase(),
  );
  return candidates
    .map((term) => ({
      term,
      count: haystacks.filter((h) => h.includes(term)).length,
    }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term));
}

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function applyCloudFilter(word) {
  els.search.value = word;
  state.search = word;
  state.visibleCount = PAGE_SIZE;
  setTab("results");
  renderFiltered();
  els.search.focus();
}

export function buildWordCloudChart(stories) {
  if (typeof d3.layout === "undefined" || !d3.layout.cloud) return null;
  const terms = computeTopTerms(stories, 60);
  if (terms.length < 3) return null;

  const topSet = new Set(terms.slice(0, 8).map((t) => t.term));
  const { card, body } = vizCard("Common Words Across Stories");
  let activeLayout = null;

  registerViz(card, body, (host, width) => {
    if (activeLayout) activeLayout.stop();
    const height = Math.max(220, Math.min(340, Math.round(width * 0.42)));
    const counts = terms.map((t) => t.count);
    const size = d3
      .scaleSqrt()
      .domain([Math.min(...counts), Math.max(...counts)])
      .range([13, Math.max(26, Math.min(46, width / 14))]);

    activeLayout = d3.layout
      .cloud()
      .size([width, height])
      .words(
        terms.map((t) => ({
          text: t.term,
          count: t.count,
          size: size(t.count),
        })),
      )
      .padding(2)
      .rotate(0)
      .font(CLOUD_FONT_FAMILY)
      .fontWeight(600)
      .fontSize((d) => d.size)
      .random(mulberry32(42))
      .on("end", (words) => {
        const svg = d3
          .select(host)
          .append("svg")
          .attr("width", width)
          .attr("height", height)
          .attr("role", "img")
          .attr(
            "aria-label",
            `Word cloud of the ${terms.length} most common words across the ` +
              "filtered stories, sized by how many stories mention each word. " +
              "Full counts in the table view.",
          );
        svg
          .append("g")
          .attr("transform", `translate(${width / 2},${height / 2})`)
          .selectAll("text")
          .data(words)
          .join("text")
          .attr(
            "class",
            (d) => `viz-cloud-word${topSet.has(d.text) ? " is-top" : ""}`,
          )
          .attr("transform", (d) => `translate(${d.x},${d.y})`)
          .attr("text-anchor", "middle")
          .style("font-family", CLOUD_FONT_FAMILY)
          .style("font-weight", 600)
          .style("font-size", (d) => `${d.size}px`)
          .attr("tabindex", 0)
          .attr("role", "button")
          .attr(
            "aria-label",
            (d) =>
              `${d.text}: in ${formatNumber(d.count)} stories. ` +
              "Press Enter to filter the story list to this word.",
          )
          .text((d) => d.text)
          .on("pointermove", (event, d) => {
            showTooltip(
              d.text,
              [
                {
                  value: formatNumber(d.count),
                  label: d.count === 1 ? "story" : "stories",
                },
              ],
              event.clientX,
              event.clientY,
              "Click to filter the story list",
            );
          })
          .on("pointerleave", hideTooltip)
          .on("click", (event, d) => applyCloudFilter(d.text))
          .on("keydown", (event, d) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              applyCloudFilter(d.text);
            }
          });
      });
    activeLayout.start();
  });

  appendChartTable(
    card,
    [{ label: "Word" }, { label: "Stories", num: true }],
    terms.map((t) => [t.term, formatNumber(t.count)]),
  );

  return card;
}