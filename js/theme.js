import { els } from "./dom.js";
import { state } from "./state.js";

export function applyTheme(theme, persist = true) {
  state.theme = theme;
  if (theme === "auto") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = theme;
  }
  els.themeToggle.textContent = `Theme: ${theme[0].toUpperCase()}${theme.slice(1)}`;
  if (persist) {
    try {
      localStorage.setItem("newsbot-theme", theme);
    } catch {}
  }
}