import { PAGE_SIZE } from "./config.js";

export const state = {
  runs: [],
  selectedRunIds: [],
  loadedRuns: [],
  stories: [],
  filtered: [],
  search: "",
  type: "all",
  visibleCount: PAGE_SIZE,
  theme: "auto",
  tab: "results",
};