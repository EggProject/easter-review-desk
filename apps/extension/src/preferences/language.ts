import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { resolvePreference } from "@easter-review-desk/http-contract/preferences/resolve"
import { defaultLanguage, storageKey } from "@easter-review-desk/i18n/runtime"
import { extensionTitles } from "@easter-review-desk/translations/labels"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { Schema } from "effect"
import { config } from "../config/settings.ts"

export type ExtensionPage = keyof ReturnType<typeof extensionTitles>

const isLanguage = Schema.is(Language)

export async function createLanguagePreference(page: ExtensionPage) {
  const storage = chrome.storage[config.storageArea]
  const target = document
  let latest: Language | undefined
  let display: ((language: Language) => void) | undefined

  function changed(changes: Record<string, chrome.storage.StorageChange>, area: string) {
    if (area !== config.storageArea || !(storageKey in changes)) return
    latest = resolvePreference(undefined, changes[storageKey]?.newValue, isLanguage, defaultLanguage)
    display?.(latest)
  }

  // A change during the initial read takes precedence over its earlier snapshot.
  chrome.storage.onChanged.addListener(changed)
  const values = await storage.get(storageKey).catch(() => undefined)
  const initial = resolvePreference(latest, values?.[storageKey], isLanguage, defaultLanguage)
  const translations = await createTranslations(initial, target.documentElement)
  function updateTitle() {
    target.title = extensionTitles(translations.t)[page]
  }
  updateTitle()
  display = language => {
    if (language !== translations.language) void translations.changeLanguage(language, updateTitle)
  }
  if (latest && latest !== initial) display(latest)

  let writing = Promise.resolve()
  let unavailable = values === undefined
  function persist(language: Language | null) {
    // Remove the previous account's value only after its last write has settled.
    writing = writing.then(async () => {
      try {
        if (language === null) await storage.remove(storageKey)
        else await storage.set({ [storageKey]: language })
        // After a storage failure, the stored value may already match and emit no event.
        if (unavailable) display?.(language ?? defaultLanguage)
        unavailable = false
      } catch {
        unavailable = true
        display?.(language ?? defaultLanguage)
      }
    })
    return writing
  }

  return {
    apply(preferences: Preferences | undefined) {
      if (preferences?.language) return persist(preferences.language)
    },
    clear() {
      return persist(null)
    },
    dispose() {
      chrome.storage.onChanged.removeListener(changed)
      display = undefined
    },
  }
}
