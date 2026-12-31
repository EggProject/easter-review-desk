import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createInstance, type ResourceLanguage } from "i18next"
import { initReactI18next } from "react-i18next"
import englishCommon from "../locales/en/common.json" with { type: "json" }
import englishExtension from "../locales/en/extension.json" with { type: "json" }
import englishWeb from "../locales/en/web.json" with { type: "json" }
import hungarianCommon from "../locales/hu/common.json" with { type: "json" }
import hungarianExtension from "../locales/hu/extension.json" with { type: "json" }
import hungarianWeb from "../locales/hu/web.json" with { type: "json" }
import { defaultLanguage, i18nConfig } from "./config.ts"
import type {} from "./i18next.d.ts"

export type { i18n, TFunction } from "i18next"
export { getI18n, setI18n, Trans, useTranslation } from "react-i18next"

export async function createTranslations(
  language: Language = defaultLanguage,
  root: Pick<HTMLElement, "lang"> = document.documentElement,
) {
  const translations = createInstance().use(initReactI18next)
  translations.on("languageChanged", current => {
    root.lang = current
  })
  await translations.init({
    lng: language,
    supportedLngs: Language.literals,
    ns: [...i18nConfig.namespaces],
    defaultNS: i18nConfig.defaultNamespace,
    resources: {
      hu: { common: hungarianCommon, web: hungarianWeb, extension: hungarianExtension },
      en: { common: englishCommon, web: englishWeb, extension: englishExtension },
    } satisfies Record<Language, ResourceLanguage>,
    initAsync: false,
    fallbackLng: false,
    returnEmptyString: false,
    interpolation: { escapeValue: false },
  })
  return translations
}
