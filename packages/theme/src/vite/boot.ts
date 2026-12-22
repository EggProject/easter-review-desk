import { themeConfig, type Mode } from "../config.ts"
import { darkQuery } from "../mode.ts"

export type InitialMode = Mode | "system"

// Only validated identifiers and fixed mode names enter the HTML. Storage
// can be inaccessible in an embedded or opaque origin.
export function themeBoot(ids: readonly string[], initialMode: InitialMode, external: boolean) {
  return `(() => {
  const root = document.documentElement.dataset;
  let stored;
  try { stored = localStorage.getItem(${JSON.stringify(themeConfig.storageKey)}); } catch {}
  const chosen = ${JSON.stringify(ids)}.includes(stored);
  root.theme = chosen ? stored : ${JSON.stringify(themeConfig.default)};
  const mode = ${external ? 'chosen ? "system" : ' : ""}${JSON.stringify(initialMode)};
  if (mode === "system") {
    root.systemMode = "";
    root.mode = matchMedia(${JSON.stringify(darkQuery)}).matches ? "dark" : "light";
  } else {
    root.mode = mode;
  }
})();`
}
