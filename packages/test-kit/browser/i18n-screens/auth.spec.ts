import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, mergeTests, type Page } from "@playwright/test"
import settings from "@easter-review-desk/i18n/config.json" with { type: "json" }
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { observe } from "@easter-review-desk/browser-harness/browser/i18n/collect"
import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { test as pinnedTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { catalogues } from "../app-routes/decision-language.ts"
import { test as isolatedDesk } from "../auth-flows/preferences.ts"
import { openConsent } from "../theme-screens/scenes/auth.ts"
import { activeLanguage, checkScreen, modes, type Mode } from "./check.ts"
import { fixtureTexts } from "./config.ts"
import { initial, prepareWeb, switchWeb } from "./web.ts"

const test = mergeTests(pinnedTheme, isolatedDesk)

// The public routes have no authenticated preference request. A successful
// sign-in clears the cache, so seed the consent document before its own render.
async function preparePublic(page: Page, origin: string, mode: Mode) {
  await observe(page)
  if (mode === "en") {
    await page.addInitScript(({ origin, key }) => {
      if (location.origin === origin) localStorage.setItem(key, "en")
    }, { origin, key: settings.storageKey })
  }
}

// Only the other tab needs access to the settings. Restore the signed-out
// context before testing the retry on the original page.
async function switchSignedOut(page: Page, url: string, mode: Mode) {
  if (mode !== "live") return
  await authenticate(page.context(), url)
  try {
    await switchWeb(page, url, mode)
  } finally {
    await page.context().clearCookies()
  }
}

async function expectSignIn(page: Page, language: Language) {
  const { signIn } = catalogues[language]
  await expect(page.getByLabel(signIn.password)).toBeVisible()
  await expect(page.getByLabel(signIn.email)).toHaveValue("")
  await expect(page.getByRole("button", { name: signIn.submit, exact: true })).toBeEnabled()
}

async function expectKeys(page: Page, language: Language) {
  const { account } = catalogues[language].navigation
  const keys = page.getByRole("dialog", { name: account.title, exact: true })
  await expect(keys.getByRole("button", { name: account.create, exact: true })).toBeEnabled()
  await expect(keys.getByRole("alert")).toHaveCount(0)
}

const failures = [
  { key: "invalid", status: 401 },
  { key: "locked", status: 403 },
  { key: "offline", status: null },
  { key: "connection", status: 400 },
] as const

for (const mode of modes) {
  const before = initial(mode)
  const after = activeLanguage(mode)
  const { signIn, consent, navigation } = catalogues[before]

  test("sign-in in " + mode, async ({ page, desk }) => {
    await preparePublic(page, desk.url, mode)
    await page.goto(desk.url)
    await expectSignIn(page, before)
    await switchSignedOut(page, desk.url, mode)
    await expectSignIn(page, after)
    await checkScreen(page, "belepes", mode)
  })

  for (const { key, status } of failures) {
    test("sign-in error " + key + " in " + mode, async ({ page, desk }) => {
      await preparePublic(page, desk.url, mode)
      const attempts: string[] = []
      await page.route(desk.url + "/api/auth/sign-in/email", route => {
        attempts.push(route.request().method())
        return status === null
          ? route.abort("internetdisconnected")
          : route.fulfill({ status, json: { message: "Untranslated test response" } })
      })
      await page.goto(key === "connection" ? desk.url + "/login" : desk.url)
      await expectSignIn(page, before)
      await page.getByLabel(signIn.email).fill("fixture@example.invalid")
      await page.getByLabel(signIn.password).fill("fixture")
      await page.getByRole("button", { name: signIn.submit, exact: true }).click()
      const alert = page.getByRole("alert")
      await expect(alert).toHaveText(signIn[key])
      await switchSignedOut(page, desk.url, mode)
      await expect(alert).toHaveText(catalogues[after].signIn[key])
      expect(attempts).toEqual(["POST"])
      await checkScreen(page, "belepes-" + key, mode)
    })
  }

  test("MCP consent in " + mode, async ({ page, desk }) => {
    await preparePublic(page, desk.url, mode)
    const { client, redirect } = await openConsent(page, desk, {
      email: signIn.email, password: signIn.password, submit: signIn.submit, allow: consent.allow,
    })
    await switchWeb(page, desk.url, mode)
    const labels = catalogues[after].consent
    await expect(page.getByRole("button", { name: labels.allow, exact: true })).toBeEnabled()
    await expect(page.getByRole("button", { name: labels.reject, exact: true })).toBeEnabled()
    await expect(page.getByText(labels.offline, { exact: true })).toBeVisible()
    await expect(page.locator("main dl > dd")).toHaveText([client, redirect])
    await checkScreen(page, "hozzajarulas", mode, [client, ...fixtureTexts("browser/theme-screens/scenes/auth.ts")])
  })

  test("extension key management in " + mode, async ({ page, desk }) => {
    await authenticate(page.context(), desk.url)
    await prepareWeb(page, desk.url, mode, queue.clock)
    const session = page.waitForResponse(desk.url + "/html/.session")
    await page.goto(desk.url + "/?screen=decisions")
    expect((await session).status()).toBe(204)
    await expect(page.getByText(navigation.decision.empty, { exact: true })).toBeVisible()
    await page.getByRole("button", { name: navigation.account.open, exact: true }).click()
    await expectKeys(page, before)
    await switchWeb(page, desk.url, mode)
    await expectKeys(page, after)
    await checkScreen(page, "kulcskezeles", mode, fixtureTexts("browser/live-page-submit/service.ts"))
  })

  test("session failure and retry in " + mode, async ({ page, desk }) => {
    await preparePublic(page, desk.url, mode)
    const ticket = desk.url + "/api/html-ticket"
    await page.route(ticket, route => route.fulfill({ status: 503 }), { times: 1 })
    const failure = page.waitForResponse(ticket)
    await page.goto(desk.url)
    expect((await failure).status()).toBe(503)
    const alert = page.getByRole("alert")
    await expect(alert).toHaveText(catalogues[before].session.title)
    await switchSignedOut(page, desk.url, mode)
    const { session } = catalogues[after]
    await expect(alert).toHaveText(session.title)
    await checkScreen(page, "munkamenet-hiba", mode)
    const retry = page.waitForResponse(ticket)
    await page.getByRole("button", { name: session.retry, exact: true }).click()
    expect((await retry).status()).toBe(401)
    await expectSignIn(page, after)
  })
}
