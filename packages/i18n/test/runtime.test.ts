import { afterEach, expect, it } from "@effect/vitest"
import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { getI18n, setI18n } from "react-i18next"
import { i18nConfig } from "../src/config.ts"
import { applicationLabels, extensionTitles } from "../src/labels.ts"
import { createTranslations } from "../src/runtime.ts"

const previous = getI18n()
afterEach(() => {
  setI18n(previous)
})

it("makes the default catalogue available to React immediately and follows language changes", async () => {
  const root = { lang: "" }
  const ready = createTranslations(undefined, root)
  const translations = getI18n()
  expect(translations.options.initAsync).toBe(false)
  expect(translations.t("web:language")).toBe("Nyelv")
  expect(root.lang).toBe("hu")
  expect(extensionTitles(translations.t)).toStrictEqual({
    options: "Beállítások • Review Desk",
    sidePanel: "Jelölések • Review Desk",
  })
  expect(await ready).toBe(translations)
  for (const language of Language.literals) {
    for (const namespace of i18nConfig.namespaces) {
      expect(translations.hasResourceBundle(language, namespace)).toBe(true)
    }
  }

  await translations.changeLanguage("en")
  expect(root.lang).toBe("en")
  expect(extensionTitles(translations.t)).toStrictEqual({
    options: "Settings • Review Desk",
    sidePanel: "Marks • Review Desk",
  })
  expect(applicationLabels(translations.t)).toStrictEqual({
    brand: "Review Desk",
    language: "Language",
    languageNames: { hu: "Magyar", en: "English" },
  })
})

it("returns the key for missing and empty entries even with another language bundled", async () => {
  const root = { lang: "" }
  const translations = await createTranslations("en", root)
  expect(root.lang).toBe("en")
  expect(translations.t("web:language")).toBe("Language")
  expect(translations.t("web:language", { lng: "hu" })).toBe("Nyelv")
  translations.removeResourceBundle("en", "web")
  expect(translations.t("web:language")).toBe("language")
  translations.addResourceBundle("en", "web", { language: "" })
  expect(translations.t("web:language")).toBe("language")
})
