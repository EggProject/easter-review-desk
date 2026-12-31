import { createInstance } from "i18next"
import type { I18nConfig } from "./config.ts"
import { runtimeOptions } from "./runtime.ts"

export type { i18n, TFunction } from "i18next"

export async function createTranslations(
  settings: Pick<I18nConfig, "defaultLanguage" | "defaultNamespace" | "namespaces">,
  language = settings.defaultLanguage,
  translations = createInstance(),
) {
  await translations.init(runtimeOptions(language, settings))
  return translations
}
