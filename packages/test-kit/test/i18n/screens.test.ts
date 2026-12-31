import { expect, it } from "vitest"
import { catalogues } from "../../browser/app-routes/decision-language.ts"
import { unexpected } from "../../browser/i18n-screens/check.ts"
import { fixtureTexts } from "../../browser/i18n-screens/config.ts"
import type { Sample } from "@easter-review-desk/browser-harness/browser/i18n/collect"

const prototype = fixtureTexts("fixtures/prototype/snapshot.json")
const decisions = fixtureTexts("browser/app-routes/decision-cases.ts")

it("keeps a batch page name out of the English sign-in button and its accessible name", () => {
  const text = catalogues.hu.signIn.submit
  const leaks = [{ path: "button/#text", text }, { path: "button/@aria-label", text }]
  const page: Sample = { path: "div/#text", text, field: "page" }
  const label: Sample = { path: "button/@aria-label", text: "Select Belépés, 390 px", field: "page" }
  expect(unexpected("en", leaks)).toEqual(leaks)
  expect(unexpected("en", [...leaks, page, label], prototype)).toEqual(leaks)
  expect(unexpected("en", [page, label], decisions)).toEqual([page, label])
  expect(unexpected("hu", leaks)).toEqual([])
})

it("accepts overlapping fixture labels only in their assigned fields", () => {
  const content = [...prototype, ...decisions]
  const fields: Sample[] = [
    { field: "note", path: "span/#text", text: "Kép" },
    { field: "page", path: "div/#text", text: "Beállítások" },
    { field: "option", path: "label/#text", text: "Rendben" },
    { field: "option", path: "label/#text", text: "Változtatás kell" },
    { field: "side", path: "img/@alt", text: "Mostani állapot" },
  ]
  const controls = fields.map(({ text }) => ({ path: "button/#text", text }))
  expect(unexpected("live", [...fields, ...controls], content)).toEqual(controls)
  const foreign = { path: "h1/#text", text: "Módosítsuk?" }
  expect(unexpected("en", [foreign], prototype)).toEqual([foreign])
  expect(unexpected("en", [foreign], decisions)).toEqual([])
})

it.each(["hu", "en"] as const)("checks grouped integers and decimal separators in %s against the configured formats", language => {
  const other = language === "en" ? "hu" : "en"
  const format = (locale: string, value: number) => new Intl.NumberFormat(locale).format(value)
  const age = (value: string) => catalogues[language].navigation.time.days_other.replace("{{count, number}}", value)
  const samples = (locale: string) => [age(format(locale, 12345)), format(locale, 12345.6), format(locale, 12.5)]
    .map(text => ({ path: "time/#text", text }))
  const wrong = samples(other)
  expect(unexpected(language, [...samples(language), ...wrong])).toEqual(wrong)
  const spaced = { path: "time/#text", text: "12 345 days ago" }
  expect(unexpected("en", [spaced])).toEqual([spaced])
})
