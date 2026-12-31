import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { resolvePreference } from "@easter-review-desk/http-contract/preferences/resolve"
import { defaultLanguage, storageKey } from "@easter-review-desk/i18n/config"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { Schema } from "effect"

const isLanguage = Schema.is(Language)

export function readLanguageCache() {
  try {
    return localStorage.getItem(storageKey)
  } catch {
    return null
  }
}

function cache(language: string | null) {
  try {
    if (language === null) localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, language)
    return true
  } catch {
    return false
  }
}

let current = defaultLanguage
let translations: Awaited<ReturnType<typeof createTranslations>> | undefined

function show(language: Language) {
  current = language
  if (translations && translations.language !== language) void translations.changeLanguage(language)
}

function apply(preferences: Preferences | undefined) {
  const language = resolvePreference(preferences?.language, readLanguageCache(), isLanguage, defaultLanguage)
  if (preferences?.language) cache(language)
  show(language)
}

export const languagePreference = {
  apply,
  async initialize() {
    translations = await createTranslations(current)
    document.title = translations.t("brand")
  },
  clear() {
    cache(null)
    show(defaultLanguage)
  },
  followStorage(event: StorageEvent) {
    if (event.storageArea === localStorage && (event.key === null || event.key === storageKey)) apply(undefined)
  },
  change(language: Language, rollback: string | null) {
    const before = current
    const written = cache(language)
    show(language)
    return (saved: Preferences | undefined, canRollback: () => boolean) => {
      if (saved?.language === language) return true
      if (canRollback()) {
        if (!written) show(before)
        else {
          if (readLanguageCache() === language) cache(rollback)
          apply(undefined)
        }
      }
      return false
    }
  },
}
