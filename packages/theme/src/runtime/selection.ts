import type { Preferences } from "@easter-review-desk/contract/http/preferences/preferences"
import type { resolvePreference } from "@easter-review-desk/contract/http/preferences/resolve"

export type InitialMode = NonNullable<Preferences["mode"]>

// The synchronous boot script embeds these functions. Keep all dependencies in their arguments.
export function readThemeCache(themeKey: string, modeKey: string) {
  try {
    return { theme: localStorage.getItem(themeKey), mode: localStorage.getItem(modeKey) }
  } catch {
    return { theme: null, mode: null }
  }
}

export function themeSelection(
  resolve: typeof resolvePreference, ids: readonly string[], fallback: string, initialMode: InitialMode, extension: boolean,
) {
  function isTheme(value: unknown): value is string {
    return ids.some(id => id === value)
  }
  function isMode(value: unknown): value is InitialMode {
    return value === "system" || value === "light" || value === "dark"
  }
  function select(cached: ReturnType<typeof readThemeCache>, server?: Pick<Preferences, "theme" | "mode">) {
    // Older extension caches contain only the theme id. A connected extension follows
    // the system until the user chooses a mode, even when both server fields are null.
    const connected = extension && (server !== undefined || isTheme(cached.theme))
    return {
      theme: resolve(server?.theme, cached.theme, isTheme, fallback),
      mode: resolve(server?.mode, cached.mode, isMode, connected ? "system" : initialMode),
    }
  }
  return { isTheme, isMode, select }
}
