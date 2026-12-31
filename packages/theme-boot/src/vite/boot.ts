import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { defaultLanguage, storageKey } from "@easter-review-desk/i18n/runtime"
import { resolvePreference } from "@easter-review-desk/http-contract/preferences/resolve"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { darkQuery } from "@easter-review-desk/theme-preferences/mode"
import { readThemeCache, themeSelection, type InitialMode } from "@easter-review-desk/theme-preferences/runtime/selection"

export type { InitialMode }

// Only validated identifiers and fixed mode names enter the HTML.
export function themeBoot(ids: readonly string[], initialMode: InitialMode, external: boolean) {
  return `(() => {
  const root = document.documentElement.dataset;
  document.documentElement.lang = ${JSON.stringify(defaultLanguage)};
  ${external ? "" : `try {
    const language = localStorage.getItem(${JSON.stringify(storageKey)});
    if (${JSON.stringify(Language.literals)}.includes(language)) document.documentElement.lang = language;
  } catch { /* Without storage the default language applies. */ }`}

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
