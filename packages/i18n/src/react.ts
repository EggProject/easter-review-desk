import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createInstance } from "i18next"
import { initReactI18next } from "react-i18next"
import { createTranslations as initialize, defaultLanguage } from "./runtime.ts"

export { getI18n, setI18n, Trans, useTranslation } from "react-i18next"

export function createTranslations(
  language: Language = defaultLanguage,
  root: Pick<HTMLElement, "lang"> = document.documentElement,
) {
  const translations = createInstance().use(initReactI18next)
  translations.on("languageChanged", current => {
    root.lang = current
  })
  return initialize(language, translations)
}
