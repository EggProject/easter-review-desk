import { translationCatalogues } from "@easter-review-desk/translation-catalogues/translation-catalogues"
import { expect, it } from "@effect/vitest"

const namespaces = ["web", "extension", "common"]

it("delivers an independent copy of the bundled messages for each caller", () => {
  const { en, hu } = translationCatalogues(namespaces)
  expect(en.web.language).toBe("Language")
  expect(hu.web.language).toBe("Nyelv")
  expect(en.extension.title.sidePanel).toBe("Marks • Review Desk")
  expect(hu.extension.title.sidePanel).toBe("Jelölések • Review Desk")
  en.common.language.en = "changed"
  expect(translationCatalogues(namespaces).en.common.language.en).toBe("English")
})

it("names an unconfigured or unavailable namespace", () => {
  expect(() => translationCatalogues(["common", "web"])).toThrow("hu:extension")
  expect(() => translationCatalogues([...namespaces, "unknown"])).toThrow("hu:unknown")
})
