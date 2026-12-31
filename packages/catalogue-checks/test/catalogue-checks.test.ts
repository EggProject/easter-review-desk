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
