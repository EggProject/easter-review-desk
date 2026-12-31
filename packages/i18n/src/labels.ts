import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { TFunction } from "i18next"
import type {} from "./i18next.d.ts"

export function applicationLabels(t: TFunction) {
  return {
    brand: t("brand"),
    language: t("language", { ns: "web" }),
    languageNames: {
      hu: t("language.hu"),
      en: t("language.en"),
    } satisfies Record<Language, string>,
  }
}

export function extensionTitles(t: TFunction) {
  return {
    options: t("title.options", { ns: "extension" }),
    sidePanel: t("title.sidePanel", { ns: "extension" }),
  }
}
