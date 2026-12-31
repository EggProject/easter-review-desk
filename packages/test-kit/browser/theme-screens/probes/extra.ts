import { themeConfig, type Mode } from "@easter-review-desk/theme-registry/theme-registry"
import type { Page } from "@playwright/test"
import { readFile, readdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { settings } from "../settings.ts"

// Serve only the test build's entry and hashed assets. The Desk still owns the
// API, OAuth redirects, uploaded HTML, and the media in each review.
export async function prepareProbe(page: Page, mode: Mode) {
  const build = new URL(`../../../../../dist/browser/web-boot-${mode}/`, import.meta.url)
  const assets = new Set((await readdir(new URL("assets/", build))).map(name => "/assets/" + name))
  const index = await readFile(new URL("index.html", build), "utf8")
  await page.addInitScript(({ key, value }) => {
    if (location.origin !== "null" && window === top) localStorage.setItem(key, value)
  }, { key: themeConfig.storageKey, value: settings.probe.id })
  await page.route(url => /^https?:$/.test(url.protocol) &&
    (assets.has(url.pathname) || ["/", "/login", "/consent"].includes(url.pathname)), async route => {
    const request = route.request()
    if (request.frame() !== page.mainFrame()) return route.fallback()
    const path = new URL(request.url()).pathname
    if (assets.has(path)) return route.fulfill({ path: fileURLToPath(new URL(path.slice(1), build)) })
    // The production server inserts the HTML origin that starts the login handshake.
    const response = await route.fetch()
    const meta = (await response.text()).match(/<meta name="review-desk-html-origin"[^>]*>/)?.[0]
    await route.fulfill({ response, body: meta ? index.replace("</head>", () => meta + "</head>") : index })
  })
}

// Runs unmodified in an extension target via CDP as well as in a page.
export function inspectProbe() {
  const style = getComputedStyle(document.body)
  const root = getComputedStyle(document.documentElement)
  const sample = document.createElement("span")
  for (const [name, actual] of [["--probe-paper", style.backgroundColor], ["--probe-ink", style.color]] as const) {
    sample.style.color = root.getPropertyValue(name)
    if (!sample.style.color || sample.style.color !== actual) throw new Error(name + " failed to paint the page: " + actual)
  }
  return true
}
