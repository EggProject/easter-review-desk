import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { translationCatalogues } from "@easter-review-desk/translation-catalogues/translation-catalogues"
import type { InitOptions } from "i18next"
import type { I18nConfig } from "./config.ts"

export function runtimeOptions(language: Language, settings: Pick<I18nConfig, "namespaces" | "defaultNamespace">) {
  return {
    lng: language,
    supportedLngs: Language.literals,
    ns: [...settings.namespaces],
    defaultNS: settings.defaultNamespace,
    resources: translationCatalogues(settings.namespaces),
    initAsync: false,
    fallbackLng: false,
    returnEmptyString: false,
    interpolation: { escapeValue: false },
  } satisfies InitOptions
}
