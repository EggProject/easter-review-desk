import { config } from "@/config/settings.ts"
import { expect, it } from "@effect/vitest"
import { restrictedPage } from "@easter-review-desk/chrome-integration/page-access"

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
  expect(restrictedPage(config, url)).toBe(true)
})

it.each(["http:", "https:"])("checks access for %s pages", (protocol) => {
  const blocked = !config.protocols.some((allowed) => allowed === protocol)
  expect(restrictedPage(config, `${protocol}//127.0.0.1:4317/index.html?live=1`)).toBe(blocked)
  expect(restrictedPage(config, `${protocol}//zoldsegbolt.example/kosar`)).toBe(blocked)
})

it("applies host and path exclusions on an enabled protocol", () => {
  const scheme = config.protocols[0]
  for (const host of config.excludedHosts) expect(restrictedPage(config, `${scheme}//${host}/detail`)).toBe(true)
  const origin = `${scheme}//${config.restrictedHost}`
  expect(restrictedPage(config, origin + config.restrictedPath + "/detail")).toBe(true)
  expect(restrictedPage(config, origin + "/help")).toBe("/help".startsWith(config.restrictedPath))
})
