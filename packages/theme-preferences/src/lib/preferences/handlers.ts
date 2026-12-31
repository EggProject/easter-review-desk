import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { preferencesPath, type Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { storageKey } from "@easter-review-desk/i18n/runtime"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { readThemeCache, type InitialMode } from "../../runtime/selection.ts"
import { createThemePreference, type ThemeChange } from "../../theme-preferences.ts"
import { Struct } from "effect"
import { readPreferences, savePreferences } from "../preferences.ts"
import { languagePreference, readLanguageCache } from "./language.ts"
import { advancePreferenceRevision, readPreferenceRevision } from "./revision.ts"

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

const storageKeys = { theme: themeConfig.storageKey, mode: themeConfig.modeStorageKey, language: storageKey }
function snapshot() {
  const cached = readThemeCache(storageKeys.theme, storageKeys.mode)
  return { revision: readPreferenceRevision(), values: { ...cached, language: readLanguageCache() } }
}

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
        language: fieldChanged("language", current) ? null : preferences.language,
      }
    },
    dispose() {
      window.removeEventListener("storage", onStorage)
      channel.close()
    },
  }
}

export type PreferenceChange = ThemeChange | { language: Language }

export function createWebPreferences(initialMode: InitialMode) {
  const theme = createThemePreference(initialMode, "web")

  // Storage events show edits immediately, including edits that may still fail.
  // Only a confirmed field can replace its last rollback value in this tab.
  let confirmed: ReturnType<typeof snapshot> | undefined
  function refreshConfirmed(saved?: keyof typeof storageKeys) {
    const next = snapshot()
    if (confirmed?.revision && next.revision && confirmed.revision.account === next.revision.account) {
      for (const field of Struct.keys(storageKeys)) {
        if (saved !== field && confirmed.revision[field] === next.revision[field]) next.values[field] = confirmed.values[field]
      }
    }
    confirmed = next
    return next.values
  }

  const themePreference = {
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
      languagePreference.followStorage(event)
    },
  }
  const webPreferences = preferenceHandlers(languagePreference, themePreference)

  async function savePreferenceChange(patch: PreferenceChange) {
    const changes = watchPreferenceChanges()
    try {
      const rollback = refreshConfirmed()
      const complete = "language" in patch
        ? languagePreference.change(patch.language, rollback.language)
        : themePreference.change(patch, rollback)
      const saved = await savePreferences(patch)
      const field: keyof typeof storageKeys = "language" in patch ? "language" : "theme" in patch ? "theme" : "mode"
      if (!complete(saved, () => changes.canRollback(field))) return false
      if (!changes.confirm(field)) return true
      // Another tab may already have applied an older GET or made a newer edit.
      // Only the server can settle this conflict, and only for the edited field.
      const cached = refreshConfirmed(field)[field]
      if (cached !== null && cached !== saved?.[field]) {
        const latest = changes.current(await readPreferences())
        if (latest && latest[field] !== null) {
          if (field === "language") languagePreference.apply(latest)
          else theme.apply({ theme: null, mode: null, language: null, [field]: latest[field] })
          refreshConfirmed(field)
        }
      }
      return true
    } finally {
      changes.dispose()
    }
  }

  return { themePreference, webPreferences, savePreferenceChange }
}
