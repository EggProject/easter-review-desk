import { expect, it } from "@effect/vitest"
import { entryModule } from "@easter-review-desk/browser-harness/browser/entry-module"

const start = "https://desk.example.test/views/index.html"

it.each([
  ['<script type="module" crossorigin src="/bundle.js"></script>', "/bundle.js"],
  ["<script src='app.js' type='module'></script>", "/views/app.js"],
  ['<script type="module" src="main.js?one=1&amp;two=2"></script>', "/views/main.js?one=1&two=2"],
])("resolves the external module in %s", (html, path) => {
  expect(entryModule(html, start)).toBe("https://desk.example.test" + path)
})

it("ignores comments, classic scripts, inline modules and unrelated attributes", () => {
  const html = [
    '<!-- <script type="module" src="old.js"></script> -->',
    '<script data-type="module" src="classic.js"></script>',
    '<script type="module" data-src="inline.js"></script>',
    '<script type="module" src="main.js"></script>',
  ].join("\n")
  expect(entryModule(html, start)).toBe("https://desk.example.test/views/main.js")
})

it.each([
  '<script type="module"></script>',
  '<script type="module" src=""></script>',
  '<script type="module" src="one.js"></script><script type="module" src="two.js"></script>',
])("rejects a page without a unique external module in %s", html => {
  expect(() => entryModule(html, start)).toThrow("Expected one main module in " + start)
})
