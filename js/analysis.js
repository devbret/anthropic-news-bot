import { el, els, formatNumber } from "./dom.js";
import { loadRunLog, logHotInfo, runLabel } from "./runs.js";
import { state } from "./state.js";

const ANALYSIS_SENTINEL = "\u001e";
let analysisRunning = false;

function hotStoriesInView() {
  return state.filtered.filter((s) => s.hot);
}

function setAnalysisStatus(message) {
  els.analysisStatus.textContent = message;
}

export function updateAnalysisButton() {
  if (!els.analyzeButton) return;
  const count = hotStoriesInView().length;
  els.analyzeButton.textContent = analysisRunning
    ? "Analyzing..."
    : `Analyze ${formatNumber(count)} super-hot ${count === 1 ? "story" : "stories"} with Claude`;
  els.analyzeButton.disabled = !analysisRunning && count === 0;
  els.analyzeButton.setAttribute("aria-busy", String(analysisRunning));
}

function appendInline(parent, text) {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) {
      parent.appendChild(
        document.createTextNode(text.slice(last, match.index)),
      );
    }
    const token = match[0];
    if (token.startsWith("**")) {
      parent.appendChild(el("strong", "", token.slice(2, -2)));
    } else {
      parent.appendChild(el("code", "", token.slice(1, -1)));
    }
    last = match.index + token.length;
  }
  if (last < text.length) {
    parent.appendChild(document.createTextNode(text.slice(last)));
  }
}

function renderMarkdownInto(container, text) {
  container.textContent = "";
  let list = null;
  let paragraph = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    const p = el("p");
    appendInline(p, paragraph.join(" "));
    container.appendChild(p);
    paragraph = [];
  };

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      list = null;
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      list = null;
      const h = el(heading[1].length <= 2 ? "h4" : "h5", "md-heading");
      appendInline(h, heading[2]);
      container.appendChild(h);
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.*)$/);
    const numbered = line.match(/^(\d+)[.)]\s+(.*)$/);
    if (bullet || numbered) {
      flushParagraph();
      const tag = numbered ? "OL" : "UL";
      if (!list || list.tagName !== tag) {
        list = el(tag.toLowerCase(), "md-list");
        if (numbered) {
          const start = parseInt(numbered[1], 10);
          if (Number.isFinite(start) && start > 1) list.start = start;
        }
        container.appendChild(list);
      }
      const li = el("li");
      appendInline(li, numbered ? numbered[2] : bullet[1]);
      list.appendChild(li);
      continue;
    }

    list = null;
    paragraph.push(line);
  }
  flushParagraph();
}

export async function runAnalysis() {
  if (analysisRunning) return;
  const stories = [...hotStoriesInView()].sort((a, b) => {
    const ta = Number.isFinite(a.time) ? a.time : -Infinity;
    const tb = Number.isFinite(b.time) ? b.time : -Infinity;
    return tb - ta;
  });
  if (!stories.length) return;
  const loadedRuns = state.loadedRuns.slice();

  analysisRunning = true;
  updateAnalysisButton();
  setAnalysisStatus("Collecting the agent's notes...");
  els.analysisOutput.hidden = false;
  els.analysisOutput.textContent = "";

  try {
    await Promise.allSettled(loadedRuns.map((entry) => loadRunLog(entry.run)));

    const payload = {
      stories: stories.map((s) => {
        const info = (logHotInfo.get(s.runId) || {})[s.url] || {};
        return {
          title: s.title,
          source: s.source,
          published: Number.isFinite(s.time)
            ? new Date(s.time).toISOString()
            : null,
          url: s.url,
          run: s.runLabel,
          keyword: info.keyword || null,
          agent_reason: info.reason || null,
          excerpt: s.story.slice(0, 500),
        };
      }),
      runs: loadedRuns.map((entry) => ({
        run: runLabel(entry.run),
        root_keyword: entry.run.root_keyword,
        searches: entry.run.search_count,
        stories: entry.run.all_stories_count,
        super_hot: entry.run.super_hot_count,
      })),
    };

    setAnalysisStatus("Claude is reading the stories...");
    let res;
    try {
      res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      setAnalysisStatus(
        "Could not reach the analysis endpoint. Serve the dashboard with " +
          "python3 serve.py (instead of python3 -m http.server) and try again.",
      );
      els.analysisOutput.hidden = true;
      return;
    }

    if (!res.ok) {
      let message = `Analysis failed (HTTP ${res.status}).`;
      if (res.status === 501 || res.status === 405) {
        message =
          "This server can't run analyses. Serve the dashboard with " +
          "python3 serve.py (instead of python3 -m http.server) and retry.";
      } else {
        try {
          const err = await res.json();
          if (err && err.error) message = `Analysis failed: ${err.error}`;
        } catch {}
      }
      setAnalysisStatus(message);
      els.analysisOutput.hidden = true;
      return;
    }

    const model = res.headers.get("X-Analysis-Model") || "Claude";
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let renderQueued = 0;
    const renderVisible = () => {
      const cut = buffer.indexOf(ANALYSIS_SENTINEL);
      renderMarkdownInto(
        els.analysisOutput,
        cut >= 0 ? buffer.slice(0, cut) : buffer,
      );
    };
    const scheduleRender = () => {
      if (renderQueued) return;
      renderQueued = requestAnimationFrame(() => {
        renderQueued = 0;
        renderVisible();
      });
    };

    let interrupted = false;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        scheduleRender();
      }
      buffer += decoder.decode();
    } catch {
      interrupted = true;
    }
    if (renderQueued) {
      cancelAnimationFrame(renderQueued);
      renderQueued = 0;
    }
    renderVisible();

    const cut = buffer.indexOf(ANALYSIS_SENTINEL);
    const text = (cut >= 0 ? buffer.slice(0, cut) : buffer).trim();
    let meta = null;
    if (cut >= 0) {
      try {
        meta = JSON.parse(buffer.slice(cut + 1));
      } catch {}
    }

    if (!text) {
      setAnalysisStatus(
        interrupted
          ? "The connection dropped before Claude answered - try again."
          : "Claude returned an empty analysis - try again.",
      );
      els.analysisOutput.hidden = true;
      return;
    }

    const base =
      `Analyzed ${formatNumber(stories.length)} super-hot ` +
      `${stories.length === 1 ? "story" : "stories"} with ${model}. ` +
      "Reflects the run selection and filters at the moment you clicked.";
    if (interrupted || !meta) {
      setAnalysisStatus(
        `${base} The connection ended before Claude finished - this may be incomplete.`,
      );
    } else if (meta.stop_reason === "max_tokens") {
      setAnalysisStatus(
        `${base} Claude hit the length limit, so the ending may be cut off.`,
      );
    } else if (meta.stop_reason && meta.stop_reason !== "end_turn") {
      setAnalysisStatus(`${base} Claude stopped early (${meta.stop_reason}).`);
    } else {
      setAnalysisStatus(base);
    }
  } catch {
    setAnalysisStatus("Something went wrong running the analysis - try again.");
  } finally {
    analysisRunning = false;
    updateAnalysisButton();
  }
}