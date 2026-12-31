import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page, type Route } from "@playwright/test"
import { createReader } from "../../../../scripts/browser/accounts.mts"
import { authenticate, signIn } from "@easter-review-desk/browser-harness/browser/login"
import { chooseMode, languageSelector, modeControl, preferenceResponse, saveRegisteredTheme, waitForTheme } from "@easter-review-desk/browser-harness/browser/preferences"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { cached, capture, interactive, saved, setCache, signOut, test } from "./preferences.ts"

test.use({ colorScheme: "light", reducedMotion: "reduce" })

const server = { theme: "eggproject", mode: "dark" } as const
const keys = { storageKey: themeConfig.storageKey, modeStorageKey: themeConfig.modeStorageKey }

async function hold(page: Page, url: string) {
  const held = Promise.withResolvers<Route>()
  await page.route(url, route => { held.resolve(route) }, { times: 1 })
  return held
}

test("the cached theme and mode paint under the splash before the main module loads", async ({ signedIn: page }) => {
  await saveRegisteredTheme(page)
  await chooseMode(page, "Sötét")
  expect(await cached(page)).toEqual(server)
  const main = await page.locator('script[type="module"][src]').evaluate((script: HTMLScriptElement) => script.src)
  const held = await hold(page, main)
  await page.reload({ waitUntil: "commit" })
  const route = await held.promise
  await withRelease(async () => {
    await expect(page.locator("#splash")).toBeVisible()
    await expect(page.locator("#splash")).toHaveCSS("background-color", "rgb(17, 17, 20)")
    await expect(page.locator("#root")).toBeEmpty()
    await expect(page.locator("html")).toHaveAttribute("data-theme", server.theme)
    await expect(page.locator("html")).toHaveAttribute("data-mode", server.mode)
    const graphite = await page.evaluate(() => {
      const probe = document.createElement("span")
      probe.style.color = "var(--ep-bg)"
      document.body.append(probe)
      try {
        return getComputedStyle(probe).color
      } finally {
        probe.remove()
      }
    })
    expect(graphite).toMatch(/^oklab\(/)
    await expect(page.locator("body")).toHaveCSS("background-color", graphite)
  }, () => route.continue())
  await interactive(page)
  await waitForTheme(page, server.theme, server.mode)
  await capture(page, "web-cached-eggproject-dark")
})

interface StartupEvent {
  event: "attributes" | "ready" | "removed"
  theme?: string
  mode?: string
  cache: { theme: string | null, mode: string | null }
}

declare global {
  interface Window {
    preferenceStartup: StartupEvent[]
  }
}

// Install before boot. app-ready does not bubble, so observe it during capture.
function recordStartup({ storageKey, modeStorageKey }: typeof keys) {
  if (window !== top) return
  localStorage.setItem(storageKey, "klasszikus")
  localStorage.setItem(modeStorageKey, "light")
  window.preferenceStartup = []
  function record(event: StartupEvent["event"]) {
    const { theme, mode } = document.documentElement.dataset
    const cache = { theme: localStorage.getItem(storageKey), mode: localStorage.getItem(modeStorageKey) }
    window.preferenceStartup.push({ event, theme, mode, cache })
  }
  document.addEventListener("app-ready", () => { record("ready") }, { capture: true, once: true })
  const observer = new MutationObserver(changes => {
    if (changes.some(change => change.type === "attributes" && change.target === document.documentElement)) {
      record("attributes")
    }
    if (changes.some(change => [...change.removedNodes].some(node => node instanceof Element && node.id === "splash"))) {
      record("removed")
      observer.disconnect()
    }
  })
  observer.observe(document, { childList: true, subtree: true, attributeFilter: ["data-theme", "data-mode"] })
}
test("a fresh context applies the server choice before app-ready and splash removal", async ({
  signedIn: original, browser, desk,
}) => {
  await saveRegisteredTheme(original)
  await chooseMode(original, "Sötét")
  expect(await saved(original)).toEqual({ ...server, language: null })
  const fresh = await browser.newContext({ colorScheme: "light", reducedMotion: "reduce" })
  await withRelease(async () => {
    await authenticate(fresh, desk.url)
    const page = await fresh.newPage()
    await page.addInitScript(recordStartup, keys)
    const held = await hold(page, new URL(preferencesPath, desk.url).href)
    await page.goto(desk.url, { waitUntil: "commit" })
    const route = await held.promise
    const initial = { theme: "eggproject", mode: "light" }
    const stale = { theme: "klasszikus", mode: "light" }
    const response = preferenceResponse(page, "GET")
    await withRelease(async () => {
      expect(route.request().method()).toBe("GET")
      await expect(page.locator("#splash")).toBeVisible()
      await expect(page.locator("#root")).toBeEmpty()
      expect(await page.evaluate(() => window.preferenceStartup)).toEqual([
        { event: "attributes", ...initial, cache: stale },
      ])
    }, () => route.continue())
    expect(await (await response).json()).toEqual({ ...server, language: null })
    await interactive(page)
    expect(await cached(page)).toEqual(server)
    const events = await page.evaluate(() => window.preferenceStartup)
    expect(events).toEqual([
      { event: "attributes", ...initial, cache: stale },
      { event: "attributes", ...server, cache: server },
      { event: "ready", ...server, cache: server },
      { event: "removed", ...server, cache: server },
    ])
    await capture(page, "web-server-eggproject-dark")
  }, () => fresh.close())
})

const empty = { theme: null, mode: null }
const newer = { theme: "eggproject", mode: "light" }
for (const { action, remove, expected, beforeRelease } of [
  { action: "signs in", remove: [], expected: empty, beforeRelease: empty },
  { action: "signs in with an empty cache", remove: Object.values(keys), expected: empty, beforeRelease: empty },
  { action: "saves both fields", remove: [], expected: newer, beforeRelease: newer },
  {
    action: "saves only the theme", remove: [keys.modeStorageKey],
    expected: { ...server, theme: newer.theme }, beforeRelease: { theme: newer.theme, mode: null },
  },
  {
    action: "saves only the mode", remove: [keys.storageKey],
    expected: { ...server, mode: newer.mode }, beforeRelease: { theme: null, mode: newer.mode },
  },
]) {
  test(`a delayed startup response cannot restore old preferences after another tab ${action}`, async ({
    signedIn: page, desk,
  }) => {
    const writesTheme = action === "saves only the theme" || action === "saves both fields"
    const initial = { ...server, theme: writesTheme ? null : server.theme }
    if (!writesTheme) await saveRegisteredTheme(page)
    await chooseMode(page, "Sötét")
    await page.evaluate(names => { for (const name of names) localStorage.removeItem(name) }, remove)
    const opening = await page.context().newPage()
    await withRelease(async () => {
      const held = await hold(opening, new URL(preferencesPath, desk.url).href)
      const ticket = opening.waitForResponse(response => new URL(response.url()).pathname === "/html/.session")
      await opening.goto(desk.url, { waitUntil: "commit" })
      const route = await held.promise
      const previous = await route.fetch()
      await withRelease(async () => {
        expect((await ticket).status()).toBe(204)
        expect(await previous.json()).toEqual({ ...initial, language: null })
        if (expected.theme === null) {
          await signOut(page)
          await signIn(page, createReader(desk.store, desk.url))
          await interactive(page)
        } else {
          if (writesTheme) await saveRegisteredTheme(page)
          if (expected.mode !== server.mode) await chooseMode(page, "Világos")
        }
        expect(await saved(page)).toEqual({ ...expected, language: null })
        expect(await cached(page)).toEqual(beforeRelease)
      }, () => route.fulfill({ response: previous }))
      await interactive(opening)
      for (const tab of [opening, page]) {
        expect(await cached(tab)).toEqual(expected)
        await expect(tab.locator("html")).toHaveAttribute("data-theme", expected.theme ?? "eggproject")
        await expect(tab.locator("html")).toHaveAttribute("data-mode", expected.mode ?? "light")
      }
    }, () => opening.close())
  })
}

for (const timing of ["before", "after"]) {
  test(`a tab opened during a pending save finishes its old read ${timing} the write`, async ({
    signedIn: page, desk,
  }) => {
    await chooseMode(page, "Sötét")
    const url = new URL(preferencesPath, desk.url).href
    const write = await hold(page, url)
    const response = preferenceResponse(page, "PATCH")
    await modeControl(page).getByText("Világos", { exact: true }).click()
    const patch = await write.promise
    const opening = await page.context().newPage()
    await withRelease(async () => {
      expect(await cached(page)).toEqual({ theme: null, mode: "light" })
      const read = await hold(opening, url)
      await opening.goto(desk.url, { waitUntil: "commit" })
      const request = await read.promise
      const previous = await request.fetch()
      expect(await previous.json()).toEqual({ theme: null, mode: "dark", language: null })
      async function finishRead() {
        await request.fulfill({ response: previous })
        await interactive(opening)
      }
      if (timing === "before") await finishRead()
      await patch.continue()
      expect((await response).status()).toBe(200)
      await expect(languageSelector(page)).toBeEnabled()
      if (timing === "after") await finishRead()
      const expected = { theme: null, mode: "light" }
      expect(await saved(page)).toEqual({ ...expected, language: null })
      for (const tab of [opening, page]) {
        await expect(tab.locator("html")).toHaveAttribute("data-mode", expected.mode)
        expect(await cached(tab)).toEqual(expected)
      }
    }, () => opening.close())
  })
}

test("preferences start while the session ticket response is held", async ({ page, desk }) => {
  await authenticate(page.context(), desk.url)
  const ticket = new URL("/api/html-ticket", desk.url).href
  const preferences = new URL(preferencesPath, desk.url).href
  const held = await hold(page, ticket)
  const requested = page.waitForRequest(request => request.url() === preferences && request.method() === "GET")
  const received = page.waitForResponse(ticket)
  await page.goto(desk.url, { waitUntil: "commit" })
  const route = await held.promise
  await withRelease(async () => {
    expect(route.request().method()).toBe("POST")
    await expect(page.locator('meta[name="review-desk-html-origin"]')).toHaveCount(1)
    await requested
  }, () => route.continue())
  expect((await received).ok()).toBe(true)
  await interactive(page)
})
test("login and consent skip the read and a signed-out 401 leaves the cache intact", async ({ page, desk }) => {
  const errors: string[] = []
  const requests: string[] = []
  const preferences = new URL(preferencesPath, desk.url).href
  const ticket = new URL("/api/html-ticket", desk.url).href
  page.on("pageerror", error => { errors.push(error.message) })
  page.on("console", message => {
    if (message.type() !== "error") return
    if ([preferences, ticket].includes(message.location().url) &&
      message.text().startsWith("Failed to load resource: the server responded with a status of 401")) return
    errors.push(message.text())
  })
  page.on("request", request => {
    if (request.url() === preferences) requests.push(request.method())
  })
  await page.goto(desk.url + "/login")
  await expect(page.getByLabel("Jelszó")).toBeVisible()
  await setCache(page, server)
  await page.goto(desk.url + "/consent")
  await expect(page.getByRole("button", { name: "Engedélyezés" })).toBeVisible()
  await expect(page.locator("#splash")).toHaveCount(0)
  expect(requests).toEqual([])
  const [response] = await Promise.all([preferenceResponse(page, "GET"), page.goto(desk.url)])
  expect(response.status()).toBe(401)
  await expect(page.getByLabel("Jelszó")).toBeVisible()
  await expect(page.locator("#splash")).toHaveCount(0)
  await waitForTheme(page, server.theme, server.mode)
  expect(await cached(page)).toEqual(server)
  expect(requests).toEqual(["GET"])
  expect(errors).toEqual([])
})

for (const state of ["empty", "cached"] as const) {
  test("an aborted preference read still opens the Desk with the " + state + " cache", async ({ page, desk }) => {
    await authenticate(page.context(), desk.url)
    if (state === "cached") {
      await page.goto(desk.url + "/login")
      await setCache(page, server)
    }
    const preferences = new URL(preferencesPath, desk.url).href
    await page.route(preferences, route => route.abort("internetdisconnected"))
    const [failure] = await Promise.all([
      page.waitForEvent("requestfailed", request => request.url() === preferences),
      page.goto(desk.url),
    ])
    expect(failure.method()).toBe("GET")
    await interactive(page)
    if (state === "cached") await waitForTheme(page, server.theme, server.mode)
    else await waitForTheme(page, "eggproject", "light")
    expect(await cached(page)).toEqual(state === "cached" ? server : { theme: null, mode: null })
  })
}
