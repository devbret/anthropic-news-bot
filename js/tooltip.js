import { els, el } from "./dom.js";

function positionTooltip(x, y) {
  const tip = els.tooltip;
  const rect = tip.getBoundingClientRect();
  let left = x + 14;
  let top = y + 14;
  if (left + rect.width > window.innerWidth - 8) {
    left = Math.max(8, x - rect.width - 14);
  }
  if (top + rect.height > window.innerHeight - 8) {
    top = Math.max(8, y - rect.height - 14);
  }
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

export function showTooltip(title, rows, x, y, sub) {
  const tip = els.tooltip;
  tip.textContent = "";
  tip.appendChild(el("div", "tooltip-title", title));

  for (const row of rows) {
    const line = el("div", "tooltip-row");
    if (row.color) {
      const key = el("span", "tooltip-key");
      key.style.background = row.color;
      line.appendChild(key);
    }
    line.appendChild(el("span", "tooltip-value", row.value));
    line.appendChild(el("span", "", row.label));
    tip.appendChild(line);
  }

  if (sub) tip.appendChild(el("div", "tooltip-sub", sub));

  tip.hidden = false;
  positionTooltip(x, y);
}

export function hideTooltip() {
  els.tooltip.hidden = true;
}