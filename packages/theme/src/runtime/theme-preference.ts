import type { Preferences } from "@easter-review-desk/contract/http/preferences/preferences"
import { resolvePreference } from "@easter-review-desk/contract/http/preferences/resolve"
import { themeConfig } from "../config.ts"
import { followSystemMode } from "../mode.ts"
import { readThemeCache, themeSelection, type InitialMode } from "./selection.ts"

export type ThemeChange = { theme: string } | { mode: InitialMode }

declare const __REVIEW_DESK_EXTRA_THEMES__: readonly string[]
const extra = typeof __REVIEW_DESK_EXTRA_THEMES__ === "undefined" ? [] : __REVIEW_DESK_EXTRA_THEMES__
export const themeItems = [
  ...themeConfig.themes.map(({ id, label }) => ({ value: id, label })),
  ...extra.map(id => ({ value: id, label: id })),
]

const { storageKey, modeStorageKey } = themeConfig

function cache(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return true
  } catch {
    // When storage is unavailable the current page can still use the server's choice.
    return false
  }
}

export function createThemePreference(initialMode: InitialMode, target: "web" | "extension") {
  const selection = themeSelection(
    resolvePreference, themeItems.map(item => item.value), themeConfig.default, initialMode, target === "extension",
  )
  const listeners = new Set<() => void>()
  let current = { theme: themeConfig.default, mode: initialMode }
  let stop: ReturnType<typeof followSystemMode>
  let pending: { key: string } | undefined

  function show(next: typeof current) {
    stop?.()
    const root = document.documentElement.dataset
    root.theme = next.theme
    if (next.mode === "system") root.systemMode = ""
    else {
      delete root.systemMode
      root.mode = next.mode
    }
    stop = followSystemMode()
    current = next
    listeners.forEach(listener => { listener() })
  }

  function apply(preferences: Preferences | undefined) {
    const cached = readThemeCache(storageKey, modeStorageKey)
    const next = selection.select(cached, preferences)
    if (selection.isTheme(preferences?.theme)) cache(storageKey, next.theme)
    if (selection.isMode(preferences?.mode) || (target === "extension" && preferences && !selection.isMode(cached.mode))) {
      cache(modeStorageKey, next.mode)
    }
    show(next)
  }

  function followStorage(event: Pick<StorageEvent, "storageArea" | "key">) {
    if (event.storageArea !== localStorage) return
    if (event.key !== null && event.key !== storageKey && event.key !== modeStorageKey) return
    if (event.key === null || event.key === pending?.key) pending = undefined
    apply(undefined)
  }

  function clear() {
    pending = undefined
    cache(storageKey, null)
    cache(modeStorageKey, null)
    show({ theme: themeConfig.default, mode: initialMode })
  }

  function change(patch: ThemeChange, rollback = readThemeCache(storageKey, modeStorageKey)) {
    const field = "theme" in patch ? "theme" : "mode"
    const key = field === "theme" ? storageKey : modeStorageKey
    const before = current
    const cached = rollback[field]
    const next = { ...before, ...patch }
    const edit = { key }
    pending = edit
    const written = cache(key, next[field])
    show(next)
    return (saved?: Preferences, canRollback?: () => boolean) => {
      // The response confirms this field only. Reapplying its full snapshot could
      // overwrite a more recent change in another tab, even before its storage event.
      const accepted = saved?.[field] === next[field]
      if (pending !== edit) return accepted
      pending = undefined
      if (accepted) return true
      // Another tab can confirm the same value without emitting a storage event.
      if (canRollback && !canRollback()) return false
      if (!written) show({ ...current, [field]: before[field] })
      else {
        if (readThemeCache(storageKey, modeStorageKey)[field] === next[field]) cache(key, cached)
        apply(undefined)
      }
      return false
    }
  }

  return {
    apply,
    clear,
    change,
    followStorage,
    getSnapshot: () => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    dispose() {
      stop?.()
      listeners.clear()
    },
  }
}
