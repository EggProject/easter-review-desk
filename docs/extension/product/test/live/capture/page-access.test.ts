import { expect, it } from "@effect/vitest"
import { restrictedPage } from "../../../lib/live/capture/page-access.ts"

it.each([
  ["a missing address", undefined],
  ["a Chrome page", "chrome://extensions"],
  ["the new tab page", "chrome://newtab"],
  ["another extension's page", "chrome-extension://abcdefghijklmnop/page.html"],
  ["an internal browser page", "devtools://devtools/bundled/inspector.html"],
  ["a blank page", "about:blank"],
  ["the Chrome Web Store", "https://chromewebstore.google.com/detail/review-desk/abc"],
  ["the legacy store address", "https://chrome.google.com/webstore/detail/abc"],
  ["a value that is not an address", "not an address"],
])("refuses %s", (_name, url) => {
  expect(restrictedPage(url)).toBe(true)
})

it.each([
  ["a shop page", "https://zoldsegbolt.example/kosar"],
  ["a local page with a query", "http://127.0.0.1:4317/index.html?live=1"],
  ["a Chrome help page that is not the store", "https://chrome.google.com/help"],
])("allows %s", (_name, url) => {
  expect(restrictedPage(url)).toBe(false)
})
