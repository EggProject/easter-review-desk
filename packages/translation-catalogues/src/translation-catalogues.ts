import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { ResourceLanguage } from "i18next"
import type {} from "./i18next.d.ts"
import englishCommon from "./locales/en/common.json" with { type: "json" }
import englishExtension from "./locales/en/extension.json" with { type: "json" }
import englishWeb from "./locales/en/web.json" with { type: "json" }
import hungarianCommon from "./locales/hu/common.json" with { type: "json" }
import hungarianExtension from "./locales/hu/extension.json" with { type: "json" }
import hungarianWeb from "./locales/hu/web.json" with { type: "json" }

const resources = {
  hu: { common: hungarianCommon, web: hungarianWeb, extension: hungarianExtension },
  en: { common: englishCommon, web: englishWeb, extension: englishExtension },
} satisfies Record<Language, ResourceLanguage>

export function translationCatalogues(namespaces: readonly string[]) {
  for (const [language, catalogue] of Object.entries(resources)) {
    for (const namespace of namespaces) {
      if (!Object.hasOwn(catalogue, namespace)) throw new RangeError(language + ":" + namespace)
    }
    for (const namespace of Object.keys(catalogue)) {
      if (!namespaces.includes(namespace)) throw new RangeError(language + ":" + namespace)
    }
  }
  return structuredClone(resources)
}
