import { resolvePreference } from "@easter-review-desk/contract/http/preferences/resolve"
import { themeConfig } from "../config.ts"
import { darkQuery } from "../mode.ts"
import { readThemeCache, themeSelection, type InitialMode } from "../runtime/selection.ts"

export type { InitialMode }

// Only validated identifiers and fixed mode names enter the HTML.
export function themeBoot(ids: readonly string[], initialMode: InitialMode, external: boolean) {
  return `(() => {
  const root = document.documentElement.dataset;
  const cached = (${readThemeCache.toString()})(${JSON.stringify(themeConfig.storageKey)}, ${JSON.stringify(themeConfig.modeStorageKey)});
  const selection = (${themeSelection.toString()})(
    ${resolvePreference.toString()}, ${JSON.stringify(ids)}, ${JSON.stringify(themeConfig.default)},
    ${JSON.stringify(initialMode)}, ${String(external)}
  );
  const { theme, mode } = selection.select(cached);
  root.theme = theme;
  if (mode === "system") {
    root.systemMode = "";
    root.mode = matchMedia(${JSON.stringify(darkQuery)}).matches ? "dark" : "light";
  } else {
    root.mode = mode;
  }
})();`
}
