import { expect, it } from "@effect/vitest"
import { readFileSync } from "node:fs"
import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { i18nConfig } from "../src/runtime.ts"
import { catalogue, compareCatalogues } from "@easter-review-desk/catalogue-checks/catalogue-checks"

function messages(language: Language) {
  const values = new Map<string, string>()
  for (const namespace of i18nConfig.namespaces) {
    const path = i18nConfig.extract.output.replace("{{language}}", language).replace("{{namespace}}", namespace)
    const file = new URL("../" + path, import.meta.url)
    const raw: unknown = JSON.parse(readFileSync(file, "utf8"))
    for (const [key, text] of catalogue(namespace, raw)) values.set(key, text)
  }
  return values
}

it("reports the exact key for a missing translation or a changed placeholder", () => {
  const source = messages("hu")
  const translation = messages("en")
  const identical = new Set(i18nConfig.identicalValues.map(({ key }) => key))
  const key = "web:language"
  translation.delete(key)
  expect(() => { compareCatalogues(source, translation, identical) }).toThrow("Missing translation for " + key)
  translation.set(key, "Language {{extra}}")
  expect(() => { compareCatalogues(source, translation, identical) }).toThrow("Different placeholders for " + key)
})

it("checks every key including named exceptions in every language", () => {
  const identical = new Set(i18nConfig.identicalValues.map(({ key }) => key))
  const source = messages(i18nConfig.defaultLanguage)
  expect(source.size).toBeGreaterThan(0)
  for (const { key, reason } of i18nConfig.identicalValues) {
    expect(reason.trim()).not.toBe("")
    expect(source.has(key), key).toBe(true)
  }
  for (const language of Language.literals) {
    if (language === i18nConfig.defaultLanguage) continue
    compareCatalogues(source, messages(language), identical)
  }
})

it.each(Language.literals)("keeps the retired theme picker out of the %s catalogue", language => {
  const values = messages(language)
  expect([...values.keys()].filter(key => key === "web:theme" || key.startsWith("web:themes."))).toEqual([])
  for (const mode of ["dark", "light", "system"]) expect(values.get("web:modes." + mode)).toBeTruthy()
})

it("keeps literal exceptions away from individual words in either language", () => {
  const words = new Set<string>()
  for (const language of Language.literals) {
    const segmenter = new Intl.Segmenter(language, { granularity: "word" })
    for (const value of messages(language).values()) {
      for (const part of segmenter.segment(value)) {
        if (part.isWordLike) words.add(part.segment)
      }
    }
  }
  for (const { pattern, reason } of i18nConfig.literalGate.words) {
    expect(reason.trim()).not.toBe("")
    const match = new RegExp("^(?:" + pattern + ")$")
    expect([...words].filter(word => match.test(word)), pattern).toStrictEqual([])
  }
})

it("keeps visible and accessible text attributes in the CLI scan", () => {
  for (const { name, reason } of i18nConfig.literalGate.attributes) {
    expect(reason.trim()).not.toBe("")
    expect(name).toMatch(/^[a-z][a-zA-Z-]*$/u)
    expect(name).not.toMatch(/^(?:aria-label|aria-description|aria-valuetext|alt|placeholder|title|value|label|children|emptyMessage)$/iu)
  }
})
