import { expect, it } from "vitest"
import { classifier } from "@easter-review-desk/browser-harness/browser/i18n/classify"

const instant = new Date("2026-03-26T14:00:00Z")
const date = (locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(instant)
const number = (locale: string) => new Intl.NumberFormat(locale).format(12345.6)

const accepts = classifier({
  messages: [
    "Save changes", "Done", "Review: {{title}}", "Updated {{date}}",
    "{{count, number}} mark", "{{count, number}} marks", "Total: {{count, number}}",
    "Press <key>Esc</key> to close.", "Choose <1>{{title}} now</1><br/>Next",
    "{{page}}, {{width}} pixels", "{{first}}{{second}} selected", "Count ({{count}}) + 1?",
    "Ő: {{name}}", "{{value}}", "{{a}} / {{b}}",
  ],
  fixtures: ["Home, page", "https://example.test/a?b=c", "r-22"],
  patterns: [String.raw`\d+|→`],
  formatted: [date("en"), number("en")],
})

it("requires a whole message after Playwright whitespace normalization", () => {
  expect(accepts("  Sa\u00adve\u00a0 \nchan\u200bges ")).toBe(true)
  expect(accepts("Save")).toBe(false)
  expect(accepts("Save changes again")).toBe(false)
  expect(accepts("Please Save changes")).toBe(false)
  expect(accepts("save changes")).toBe(false)
})

it("ignores empty samples without treating empty arguments as valid", () => {
  expect(accepts("")).toBe(true)
  expect(accepts(" \n\u00ad\u200b")).toBe(true)
  expect(accepts("Review: ")).toBe(false)
  expect(accepts("Count () + 1?")).toBe(false)
})

it.each([
  ["fixture", "Home, page"],
  ["language-independent pattern", "→"],
  ["active catalogue", "Done"],
  ["formatted date", date("en")],
  ["formatted number", number("en")],
])("accepts a placeholder filled by a %s", (_, value) => {
  expect(accepts("Review: " + value)).toBe(true)
})

it("checks plural forms, nested messages and overlapping argument boundaries", () => {
  expect(accepts("1 mark")).toBe(true)
  expect(accepts("24 marks")).toBe(true)
  expect(accepts("Review: 24 marks")).toBe(true)
  expect(accepts("Review: many marks")).toBe(false)
  expect(accepts("Home, page, 640 pixels")).toBe(true)
  expect(accepts("Home, page, unknown pixels")).toBe(false)
  expect(accepts("Doner-22 selected")).toBe(true)
  expect(accepts("Count (4) + 1?")).toBe(true)
  expect(accepts("Ő: r-22")).toBe(true)
})

it("matches only individual Trans text segments, including named and numeric tags", () => {
  for (const text of ["Press", "Esc", "to close.", "Choose", "Done now", "Save changes now", "Next"]) {
    expect(accepts(text)).toBe(true)
  }
  expect(accepts("Press Esc to close.")).toBe(false)
  expect(accepts("unknown now")).toBe(false)
})

it("keeps quoted component properties separate from translated text", () => {
  const translated = classifier({
    messages: ['Open <link title="Size > 1">details</link> or <0  title="Small" >close</0>.'],
    fixtures: [], patterns: [], formatted: [],
  })
  expect(translated("details")).toBe(true)
  expect(translated("close")).toBe(true)
  expect(translated("Small")).toBe(false)
  expect(translated("Open details or close.")).toBe(false)
})

it("does not turn punctuation and bare placeholders into wildcard messages", () => {
  expect(accepts("{{value}}")).toBe(false)
  expect(accepts("Done / 12")).toBe(false)
  expect(accepts("7 / 8")).toBe(false)
  expect(accepts("unlisted")).toBe(false)
})

it("matches complete fixtures and independent patterns without accepting fragments", () => {
  expect(accepts("https://example.test/a?b=c")).toBe(true)
  expect(accepts("https://example.test/a")).toBe(false)
  expect(accepts("r-22")).toBe(true)
  expect(accepts("22")).toBe(true)
  expect(accepts("→")).toBe(true)
  expect(accepts("22 more")).toBe(false)
  expect(accepts("more →")).toBe(false)
})

it("reports precisely the six injected leaks without flagging valid neighbours", () => {
  const leaks = [
    "Hardcoded button", "Unexpected accessible label", "inbox.review.save", "Módosítások mentése",
    "Updated " + date("hu"), "Review: made-up fixture",
  ]
  const samples = ["Save changes", "Review: r-22", ...leaks, "Updated " + date("en"), "14 marks"]
  expect(samples.filter(text => !accepts(text))).toEqual(leaks)
  expect(accepts("Server returned an unexpected response")).toBe(false)
  expect(accepts("Total: " + number("hu"))).toBe(false)
})
