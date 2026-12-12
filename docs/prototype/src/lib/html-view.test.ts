import { afterEach, expect, it, vi } from "vitest"
import { pageWithoutFrames } from "@/frame/frame-test-page"
import { bundleDocument, escapeScriptText, framedDocument } from "./html-view"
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

const token = "0123456789abcdef0123456789abcdef"
function frameDocument(html: string) {
  return framedDocument(
    {
      id: "example",
      flavor: "prototype",
      entry: "index.html",
      files: { "index.html": html },
      widths: [390],
    },
    token
  )
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it.each([
  ["<!doctype html><script>page()</script>", "<!doctype html>"],
  [
    "\uFEFF  <!-- heading -->\n<!DOCTYPE html><p>Text</p>",
    "\uFEFF  <!-- heading -->\n<!DOCTYPE html>",
  ],
  ["<html><body>Text</body></html>", ""],
  ["<!-- no doctype --> <p>Text</p><!-- <!doctype html> -->", ""],
])("inserts the script at the document start", (html, prefix) => {
  const result = frameDocument(html)
  expect(result.startsWith(prefix + "<script>")).toBe(true)
  expect(result.endsWith(html.slice(prefix.length))).toBe(true)
  expect(result.match(/<script>/g)).toHaveLength(
    html.includes("<script>") ? 2 : 1
  )
  expect(result).toContain(JSON.stringify(token))
  if (html.includes("<script>"))
    expect(result.indexOf("<script>")).toBeLessThan(
      result.indexOf("<script>page()")
    )
})

it("escapes every closing script prefix", () => {
  expect(escapeScriptText("</script> </SCRIPT")).toBe("<\\/script> <\\/SCRIPT")
})

it("runs the injected script in an isolated scope", async () => {
  const page = pageWithoutFrames()
  const html = frameDocument("<!doctype html><body></body>")
  const script = html.slice(
    html.indexOf("<script>") + 8,
    html.indexOf("</script>")
  )
  const run = new Function(
    "window",
    "document",
    "getComputedStyle",
    "KeyboardEvent",
    "PointerEvent",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "ResizeObserver",
    "MutationObserver",
    "exports",
    "module",
    "define",
    script
  )
  run(
    window,
    document,
    getComputedStyle,
    KeyboardEvent,
    PointerEvent,
    requestAnimationFrame,
    cancelAnimationFrame,
    ResizeObserver,
    MutationObserver,
    {},
    {},
    Object.assign(() => {}, { amd: true })
  )
  expect(document.currentScript?.remove).toHaveBeenCalled()
  expect(window).not.toHaveProperty("htmlToImage")
  expect(page.posted).toEqual([{ desk: "ready", token }])
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [
      {
        id: "one",
        n: 1,
        selector: "body",
        selected: false,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      },
    ],
  })
  page.draw()
  expect(page.shadow.children).toHaveLength(1)

  page.posted.length = 0
  page.send({
    desk: "capture",
    request: 1,
    selector: "body",
    x: 0,
    y: 0,
    w: 1,
    h: 1,
  })
  expect(page.posted).toEqual([])
  await vi.waitFor(() =>
    expect(page.posted).toEqual([{ desk: "picture-failed", request: 1, token }])
  )
})

it("leaves an empty framed document empty", () => {
  expect(
    framedDocument(
      {
        id: "example",
        flavor: "prototype",
        entry: "missing",
        files: {},
        widths: [390],
      },
      token
    )
  ).toBe("")
})

it("escapes <!-- in inlined scripts while preserving their values", () => {
  const source = "return ['<!--', '<script>']"
  const result = documentWith({
    "index.html": '<script src="app.js"></script>',
    "app.js": source,
  })
  expect(result).not.toContain("<!--")
  const escaped = result.slice(8, -9)
  expect(new Function(escaped)()).toEqual(new Function(source)())
})

it("escapes <!-- in script text", () => {
  expect(escapeScriptText("<!-- <script>")).toBe("<\\!-- <script>")
})

it("leaves <!-- in inlined stylesheets unchanged", () => {
  expect(
    documentWith({
      "index.html": '<link rel="stylesheet" href="style.css">',
      "style.css": 'p::after { content: "<!--" }',
    })
  ).toBe('<style>p::after { content: "<!--" }</style>')
})
