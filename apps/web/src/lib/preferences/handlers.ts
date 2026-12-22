import { preferencesPath, type Preferences } from "@easter-review-desk/contract/http/preferences/preferences"
import { themeConfig } from "@easter-review-desk/theme/config"
import { readThemeCache } from "@easter-review-desk/theme/runtime/selection"
import { createThemePreference, type ThemeChange } from "@easter-review-desk/theme/runtime/theme-preference"
import { config } from "@/config"
import { readPreferences, savePreferences } from "@/lib/preferences"
import { advancePreferenceRevision, readPreferenceRevision } from "./revision"

interface PreferenceHandler {
  apply(preferences: Preferences | undefined): void
  clear(): void
}

export function preferenceHandlers(...handlers: PreferenceHandler[]) {
  return {
    apply(preferences: Preferences | undefined) {
      for (const handler of handlers) handler.apply(preferences)
    },
    clear: () => {
      for (const handler of handlers) handler.clear()
      // Removing absent cache entries emits no storage event.
      if (advancePreferenceRevision("account")) return
      const channel = new BroadcastChannel(preferencesPath)
      try {
        channel.postMessage(null)
      } finally {
        channel.close()
      }
    },
  }
}

const storageKeys = { theme: themeConfig.storageKey, mode: themeConfig.modeStorageKey }
const theme = createThemePreference(config.theme, "web")

function snapshot() {
  return { revision: readPreferenceRevision(), values: readThemeCache(storageKeys.theme, storageKeys.mode) }
}

// Storage events show edits immediately, including edits that may still fail.
// Only a confirmed field can replace its last rollback value in this tab.
let confirmed: ReturnType<typeof snapshot> | undefined
function refreshConfirmed(saved?: keyof typeof storageKeys) {
  const next = snapshot()
  if (confirmed?.revision && next.revision && confirmed.revision.account === next.revision.account) {
    if (saved !== "theme" && confirmed.revision.theme === next.revision.theme) next.values.theme = confirmed.values.theme
    if (saved !== "mode" && confirmed.revision.mode === next.revision.mode) next.values.mode = confirmed.values.mode
  }
  confirmed = next
  return next.values
}

export const themePreference = {
  ...theme,
  apply(preferences: Preferences | undefined) {
    theme.apply(preferences)
    confirmed = snapshot()
  },
  clear() {
    confirmed = undefined
    theme.clear()
  },
  followStorage: (event: StorageEvent) => {
    if (event.storageArea === localStorage && event.key === themeConfig.preferenceRevisionKey) refreshConfirmed()
    theme.followStorage(event)
  },
}
export const webPreferences = preferenceHandlers(themePreference)

// During a request, another tab can replace the account or edit an individual
// field. In the latter case the server still owns the other fields.
export function watchPreferenceChanges() {
  let revision = readPreferenceRevision()
  const changed = new Set<string | null>()
  const channel = new BroadcastChannel(preferencesPath)
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (data === null || typeof data === "string") changed.add(data)
  }
  function onStorage(event: StorageEvent) {
    if (event.storageArea === localStorage) changed.add(event.key)
  }
  function accountChanged(current: typeof revision) {
    return changed.has(null) || current?.account !== revision?.account
  }
  function fieldChanged(field: keyof typeof storageKeys, current: typeof revision) {
    return changed.has(storageKeys[field]) || current?.[field] !== revision?.[field]
  }
  window.addEventListener("storage", onStorage)
  return {
    canRollback(field: keyof typeof storageKeys) {
      const current = readPreferenceRevision()
      return !accountChanged(current) && !fieldChanged(field, current)
    },
    confirm(field: keyof typeof storageKeys) {
      const current = readPreferenceRevision()
      if (accountChanged(current)) return false
      // A tab opened after the optimistic write can finish its GET before any
      // queued notification arrives. Publish the revision before checking the cache.
      const key = storageKeys[field]
      const next = advancePreferenceRevision(field, current)
      if (next) revision = next
      else channel.postMessage(key)
      changed.delete(key)
      return true
    },
    current(preferences: Preferences | undefined) {
      const current = readPreferenceRevision()
      if (!preferences || accountChanged(current)) return
      return {
        ...preferences,
        theme: fieldChanged("theme", current) ? null : preferences.theme,
        mode: fieldChanged("mode", current) ? null : preferences.mode,
      }
    },
    dispose() {
      window.removeEventListener("storage", onStorage)
      channel.close()
    },
  }
}

export async function saveThemeChange(patch: ThemeChange) {
  const changes = watchPreferenceChanges()
  try {
    const complete = themePreference.change(patch, refreshConfirmed())
    const saved = await savePreferences(patch)
    const field = "theme" in patch ? "theme" : "mode"
    if (!complete(saved, () => changes.canRollback(field))) return false
    if (!changes.confirm(field)) return true
    // Another tab may already have applied an older GET or made a newer edit.
    // Only the server can settle this conflict, and only for the edited field.
    const cached = refreshConfirmed(field)[field]
    if (cached !== null && cached !== saved?.[field]) {
      const latest = changes.current(await readPreferences())
      if (latest && latest[field] !== null) {
        theme.apply({ ...latest, [field === "theme" ? "mode" : "theme"]: null })
        refreshConfirmed(field)
      }
    }
    return true
  } finally {
    changes.dispose()
  }
}
