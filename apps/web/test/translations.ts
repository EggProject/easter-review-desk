import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations, getI18n, setI18n } from "@easter-review-desk/i18n/runtime"
import { onTestFinished } from "vitest"

export function testTranslations(language: Language) {
  const previous = getI18n()
  onTestFinished(() => { setI18n(previous) })
  return createTranslations(language, { lang: "" })
}
