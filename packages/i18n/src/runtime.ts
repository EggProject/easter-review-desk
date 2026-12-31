import { decodeI18nConfig } from "@easter-review-desk/translations/config"
import { createTranslations as initialize } from "@easter-review-desk/translations/translations"
import settings from "../config.json" with { type: "json" }

export const i18nConfig = decodeI18nConfig(settings)
export const { defaultLanguage, storageKey } = i18nConfig
export const createTranslations = initialize.bind(undefined, i18nConfig)
