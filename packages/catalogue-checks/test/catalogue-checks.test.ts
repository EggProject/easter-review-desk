import { catalogue, compareCatalogues } from "@easter-review-desk/catalogue-checks/catalogue-checks"
import { expect, it } from "@effect/vitest"

const source = catalogue("web", { item: { title: "{{name}} – {{count, number}}" }, brand: "Review Desk" })
const identical = new Set(["web:brand"])

it("preserves nested paths, identical exceptions and reordered placeholders", () => {
  const translated = catalogue("web", { item: { title: "{{count, number}} by {{name}}" }, brand: "Review Desk" })
  expect([...translated.keys()]).toEqual(["web:item.title", "web:brand"])
  compareCatalogues(source, translated, identical)
  expect(() => { compareCatalogues(source, translated, new Set()) }).toThrow("Identical translation for web:brand")
})

it.each(["{{name}}", "{{person}} {{count}}", "{{name}} {{count}} {{count}}"])(
  "rejects a placeholder mismatch in %s", title => {
    const translated = catalogue("web", { item: { title }, brand: "Review Desk" })
    expect(() => { compareCatalogues(source, translated, identical) }).toThrow("Different placeholders for web:item.title")
  },
)

it("rejects duplicate paths, including keys with a dot", () => {
  expect(() => catalogue("web", { item: { title: "Title" }, "item.title": "Duplicate" }))
    .toThrow("Duplicate key web:item.title")
})

it("compares entire interpolation names before formatting and preserves repeated names", () => {
  const original = catalogue("web", { item: "By {{ display name }}: {{- user.name }} ({{count, number}}) {{count}}" })
  function check(text: string) {
    compareCatalogues(original, catalogue("web", { item: text }), new Set())
  }
  check("{{count}} / {{count, number}} {{user.name}} – {{display name}}")
  expect(() => { check("{{count}} / {{count}} {{user.name}} – {{display title}}") })
    .toThrow("Different placeholders for web:item")
  expect(() => { check("{{count}} {{user.name}} – {{display name}}") }).toThrow("Different placeholders for web:item")
})
