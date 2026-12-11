import { expect, it } from "vitest"
import { bundleDocument } from "./html-view"
import type { HtmlBundle } from "./types"

function documentWith(files: HtmlBundle["files"]) {
  return bundleDocument({
    id: "example",
    flavor: "prototype",
    entry: "index.html",
    files,
    widths: [390],
  })
}

it("inlines exact stylesheet links with either ending", () => {
  expect(
    documentWith({
      "index.html":
        '<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="more.css" />',
      "style.css": "body { margin: 0 }",
      "more.css": "p { margin: 0 }",
    })
  ).toBe("<style>body { margin: 0 }</style><style>p { margin: 0 }</style>")
})

it("inlines exact external script pairs", () => {
  expect(
    documentWith({
      "index.html": '<script src="scripts/app.js"></script>',
      "scripts/app.js": "const quantity = 1",
    })
  ).toBe("<script>const quantity = 1</script>")
})

it("escapes closing script prefixes in embedded scripts", () => {
  expect(
    documentWith({
      "index.html": '<script src="app.js"></script><p>Kosár</p>',
      "app.js": 'const tags = "</script> </ScRiPt >"',
    })
  ).toBe('<script>const tags = "<\\/script> <\\/ScRiPt >"</script><p>Kosár</p>')
})

it("escapes closing style prefixes in embedded stylesheets", () => {
  expect(
    documentWith({
      "index.html": '<link rel="stylesheet" href="style.css"><p>Kosár</p>',
      "style.css": 'p::after { content: "</style> </STYLE >" }',
    })
  ).toBe(
    '<style>p::after { content: "<\\/style> <\\/STYLE >" }</style><p>Kosár</p>'
  )
})

it("preserves tags for missing files and preserves other text", () => {
  const entry =
    '<!doctype html>\n<link rel="stylesheet" href="missing.css"><script src="toString"></script><link href="style.css" rel="stylesheet"><script src="app.js" defer></script>\n<p>Kosár</p>'
  expect(
    documentWith({ "index.html": entry, "style.css": "", "app.js": "" })
  ).toBe(entry)
})

it("returns an empty document when the entry is missing", () => {
  expect(documentWith({ "other.html": "<p>Kosár</p>" })).toBe("")
})

it("preserves dollar tokens in embedded file content", () => {
  expect(
    documentWith({
      "index.html": '<script src="app.js"></script>',
      "app.js": 'const tokens = "$& $1"',
    })
  ).toBe('<script>const tokens = "$& $1"</script>')
})
