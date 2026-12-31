import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { themeConfig } from "@easter-review-desk/theme/config"
import { expect, type Page, type Route } from "@playwright/test"
import settings from "@easter-review-desk/i18n/config.json" with { type: "json" }
import { createReader } from "../../../../scripts/browser/accounts.mts"
import { authenticate, signIn } from "@easter-review-desk/browser-harness/browser/login"
import { chooseMode, chooseTheme, preferenceResponse } from "@easter-review-desk/browser-harness/browser/preferences"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { expectEnglishStartup, recordLanguageStartup } from "./language-startup.ts"
import { cachedLanguage, expectLanguage, languageControl, modeChoice, saveLanguage, selectLanguage, themeChoice } from "./language.ts"
import { cached, saved, signOut, test } from "./preferences.ts"

test.use({ colorScheme: "light", reducedMotion: "reduce" })

const empty = { theme: null, mode: null, language: null }

test("login and consent use Hungarian or the cached language without requesting preferences", async ({ page, desk }) => {
  const requests: string[] = []
  page.on("request", request => {
    if (new URL(request.url()).pathname === preferencesPath) requests.push(request.method())
  })
  for (const language of ["hu", "en"] as const) {
    if (language === "en") await page.evaluate(key => { localStorage.setItem(key, "en") }, settings.storageKey)
    for (const [path, names] of [
      ["/login", { hu: "Belépés", en: "Sign in" }],
      ["/consent", { hu: "Engedélyezés", en: "Allow" }],
    ] as const) {
      await page.goto(desk.url + path)
      await expect(page.locator("#splash")).toHaveCount(0)
      await expect(page.locator("html")).toHaveAttribute("lang", language)
      await expect(page.getByRole("button", { name: names[language], exact: true })).toBeVisible()
    }
  }
  expect(requests).toEqual([])
})

test("both tabs switch in place without changing the saved theme or mode", async ({ signedIn: page, desk }) => {
  await expectLanguage(page, "hu")
  expect(await saved(page)).toEqual(empty)
  await chooseTheme(page, "Klasszikus")
  await chooseMode(page, "Sötét")
  const other = await page.context().newPage()
  await withRelease(async () => {
    await other.goto(desk.url)
    await expectLanguage(other, "hu")
    const navigations: string[] = []
    for (const tab of [page, other]) {
      tab.on("framenavigated", frame => {
        if (frame === tab.mainFrame()) navigations.push(frame.url())
      })
    }
    const choice = { theme: "klasszikus", mode: "dark" }
    for (const language of ["en", "hu"] as const) {
      await saveLanguage(page, language)
      const classic = language === "en" ? "Classic" : "Klasszikus"
      for (const tab of [page, other]) {
        await expectLanguage(tab, language)
        await expect(themeChoice(tab, language)).toHaveText(classic)
        await expect(modeChoice(tab, language).getByRole("button", { pressed: true }))
          .toHaveText(language === "en" ? "Dark" : "Sötét")
        await expect(tab.locator("html")).toHaveAttribute("data-theme", choice.theme)
        await expect(tab.locator("html")).toHaveAttribute("data-mode", choice.mode)
        expect(await cached(tab)).toEqual(choice)
        expect(await cachedLanguage(tab)).toBe(language)
      }
      await themeChoice(page, language).click()
      await expect(page.getByRole("option")).toHaveText(themeConfig.themes.map(item => item.id === "klasszikus" ? classic : item.label))
      await page.keyboard.press("Escape")
      expect(await saved(page)).toEqual({ ...choice, language })
    }
    expect(navigations).toEqual([])
  }, () => other.close())
  await signOut(page)
  expect(await cachedLanguage(page)).toBeNull()
})

async function submitLogin(page: Page, user: ReturnType<typeof createReader>) {
  await page.locator('input[name="email"]').fill(user.email)
  await page.locator('input[name="password"]').fill(user.password)
  await Promise.all([
    page.waitForEvent("framenavigated", frame => frame === page.mainFrame()),
    page.locator('form button[type="submit"]').click(),
  ])
}

test("a saved language survives reload and a fresh sign-in before the first render", async ({ page, desk, browser }) => {
  const user = createReader(desk.store, desk.url)
  await page.goto(desk.url)
  await signIn(page, user)
  await expectLanguage(page, "hu")
  await saveLanguage(page, "en")
  expect(await saved(page)).toEqual({ ...empty, language: "en" })
  await page.reload()
  await expectLanguage(page, "en")
  const fresh = await browser.newContext()
  await withRelease(async () => {
    const next = await fresh.newPage()
    await next.goto(desk.url)
    await expect(next.getByLabel("Jelszó")).toBeVisible()
    expect(await cachedLanguage(next)).toBeNull()
    await next.addInitScript(recordLanguageStartup)
    await submitLogin(next, user)
    await expectLanguage(next, "en")
    await expectEnglishStartup(next)
    expect(await cachedLanguage(next)).toBe("en")
    expect(await saved(next)).toEqual({ ...empty, language: "en" })
  }, () => fresh.close())
})

test("server-side sign-out keeps the cached login language until the next account signs in", async ({ signedIn: page, desk }) => {
  const next = createReader(desk.store, desk.url)
  await saveLanguage(page, "en")
  const response = await page.request.post(desk.url + "/api/auth/sign-out", {
    headers: { origin: desk.url }, data: {},
  })
  expect(response.ok()).toBe(true)
  await page.reload()
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible()
  await expect(page.locator("html")).toHaveAttribute("lang", "en")
  expect(await cachedLanguage(page)).toBe("en")
  await page.addInitScript(key => {
    if (window === top && localStorage.getItem(key) === null) performance.mark("language-cleared-before-startup")
  }, settings.storageKey)
  await submitLogin(page, next)
  await expectLanguage(page, "hu")
  expect(await page.evaluate(() => performance.getEntriesByName("language-cleared-before-startup").length)).toBe(1)
  expect([null, "hu"]).toContain(await cachedLanguage(page))
  expect(await saved(page)).toEqual(empty)
})

for (const [field, hungarian, english] of [
  ["language", "A nyelv mentése nem sikerült.", "Could not save the language."],
  ["theme", "A téma mentése nem sikerült.", "Could not save the theme."],
] as const) {
  test(`visible ${field} save error follows the language in another tab`, async ({ signedIn: page, desk }) => {
    const other = await page.context().newPage()
    await withRelease(async () => {
      await other.goto(desk.url)
      await expectLanguage(other, "hu")
      const address = new URL(preferencesPath, desk.url).href
      await page.route(address, route => route.fulfill({ status: 500 }), { times: 1 })
      if (field === "language") {
        await selectLanguage(page, "en")
      } else {
        await themeChoice(page, "hu").click()
        await page.getByRole("option", { name: "Klasszikus", exact: true }).click()
      }
      const title = page.locator('[data-slot="toast-title"]')
      await expect(title).toHaveText(hungarian)
      await title.hover()
      await expectLanguage(other, "hu")
      await saveLanguage(other, "en")
      await expectLanguage(page, "en")
      await expect(title).toHaveText(english)
    }, () => other.close())
  })
}

for (const failure of ["500", "abort"] as const) {
  test(`failed language PATCH restores the previous language and cache after ${failure}`, async ({ signedIn: page, desk }) => {
    const original = failure === "500" ? "hu" : "en"
    const next = original === "hu" ? "en" : "hu"
    if (original === "en") await saveLanguage(page, original)
    const previous = await cachedLanguage(page)
    const before = { ...empty, language: original === "en" ? "en" : null }
    expect(await saved(page)).toEqual(before)
    const held = Promise.withResolvers<Route>()
    const writes: unknown[] = []
    const address = new URL(preferencesPath, desk.url).href
    page.on("request", request => {
      if (request.url() === address && request.method() === "PATCH") writes.push(request.postDataJSON())
    })
    await page.route(address, route => { held.resolve(route) }, { times: 1 })
    await selectLanguage(page, next)
    const route = await held.promise
    await withRelease(async () => {
      expect(route.request().method()).toBe("PATCH")
      await expectLanguage(page, next)
      expect(await cachedLanguage(page)).toBe(next)
      await expect(languageControl(page, next)).toBeDisabled()
      await expect(themeChoice(page, next)).toBeDisabled()
      const modes = modeChoice(page, next).getByRole("button")
      await expect(modes).toHaveCount(3)
      for (const button of await modes.all()) await expect(button).toBeDisabled()
      // A regular locator click would wait for the pending request to finish.
      const dark = modeChoice(page, next).getByRole("button", { name: next === "en" ? "Dark" : "Sötét", exact: true })
      await dark.scrollIntoViewIfNeeded()
      const box = await dark.boundingBox()
      if (!box) throw new Error("Missing dark mode button")
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await expect(page.locator("html")).toHaveAttribute("data-mode", "light")
      expect(writes).toEqual([{ language: next }])
    }, () => failure === "500" ? route.fulfill({ status: 500 }) : route.abort())
    await expectLanguage(page, original)
    await expect(languageControl(page, original)).toBeEnabled()
    const error = original === "hu" ? "A nyelv mentése nem sikerült." : "Could not save the language."
    await expect(page.getByText(error, { exact: true })).toBeVisible()
    expect(await cachedLanguage(page)).toBe(previous)
    expect(await saved(page)).toEqual(before)
    expect(writes).toEqual([{ language: next }])
  })

  test(`a failed preferences GET preserves cached English after ${failure}`, async ({ page, desk }) => {
    await authenticate(page.context(), desk.url)
    await page.goto(desk.url + "/login")
    await page.evaluate(key => { localStorage.setItem(key, "en") }, settings.storageKey)
    const address = new URL(preferencesPath, desk.url).href
    await page.route(address, route => failure === "500" ? route.fulfill({ status: 500 }) : route.abort("internetdisconnected"))
    if (failure === "500") {
      const [response] = await Promise.all([preferenceResponse(page, "GET"), page.goto(desk.url)])
      expect(response.status()).toBe(500)
    } else {
      const [request] = await Promise.all([
        page.waitForEvent("requestfailed", request => request.url() === address),
        page.goto(desk.url),
      ])
      expect(request.method()).toBe("GET")
    }
    await expectLanguage(page, "en")
    expect(await cachedLanguage(page)).toBe("en")
  })
}
