import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, test as base } from "@playwright/test"
import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { startProductionDesk } from "../live-page-submit/service.ts"
import { checkScreen, screenPairs, prepare, screenLaunch } from "./config.ts"
import { openConsent } from "./scenes/auth.ts"

const test = base.extend<object, { desk: Awaited<ReturnType<typeof startProductionDesk>> }>({
  desk: [async ({}, use) => {
    const service = await startProductionDesk()
    try {
      await use(service)
    } finally {
      await service.stop()
    }
  }, { scope: "worker" }],
})
test.describe.configure({ mode: "parallel" })
test.use({ launchOptions: screenLaunch })

for (const pair of screenPairs) {
  test.describe(pair.folder, () => {
    test.beforeEach(async ({ page }) => { await prepare(page, pair) })

    test("sign-in and MCP consent", async ({ page, desk }) => {
      await page.goto(desk.url)
      await expect(page.getByLabel("Jelszó")).toBeVisible()
      await expect(page.getByLabel("E-mail-cím")).toHaveValue("")
      await checkScreen(page, pair, "belepes")
      await openConsent(page, desk)
      // Owner preview of the test client before the deterministic screenshot mask.
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: new URL(`../../../../docs/evidence/issue-533/consent-${pair.folder}.png`, import.meta.url).pathname })
      await checkScreen(page, pair, "hozzajarulas")
    })

    test("account key management", async ({ page, desk }) => {
      await authenticate(page.context(), desk.url)
      const session = page.waitForResponse(response => response.url() === desk.url + "/html/.session")
      await page.goto(desk.url + "/?screen=decisions")
      expect((await session).status()).toBe(204)
      await expect(page.getByText("Nincs a keresésnek megfelelő döntés", { exact: true })).toBeVisible()
      await page.getByRole("button", { name: "Fiók" }).click()
      const keys = page.getByRole("dialog", { name: "A bővítmény kulcsai" })
      await expect(keys.getByRole("button", { name: "Kulcs létrehozása" })).toBeEnabled()
      await expect(keys.getByRole("alert")).toHaveCount(0)
      await checkScreen(page, pair, "kulcskezeles")
    })

    test("a failed session ticket shows the error screen and retry reaches sign-in", async ({ page, desk }) => {
      const ticket = new URL("/api/html-ticket", desk.url).href
      await page.route(ticket, route => route.fulfill({ status: 503 }), { times: 1 })
      const failure = page.waitForResponse(ticket)
      await page.goto(desk.url)
      expect((await failure).status()).toBe(503)
      await expect(page.getByRole("alert")).toHaveText("A munkamenet nem indítható el.")
      await checkScreen(page, pair, "munkamenet-hiba")

      const retry = page.waitForResponse(ticket)
      await page.getByRole("button", { name: "Újrapróbálás" }).click()
      expect((await retry).status()).toBe(401)
      await expect(page.getByLabel("Jelszó")).toBeVisible()
    })

    test("a Desk file that does not load shows the error screen and retry starts the Desk", async ({ page, desk }) => {
      await authenticate(page.context(), desk.url)
      // The preload and the import can both ask for the file, so the block stays until the retry.
      const deskFile = "**/assets/App-*.js"
      await page.route(deskFile, route => route.abort())
      await page.goto(desk.url)
      await expect(page.locator("#splash")).toHaveCount(0)
      await expect(page.getByRole("alert")).toHaveText("A munkamenet nem indítható el.")

      await page.unroute(deskFile)
      await page.getByRole("button", { name: "Újrapróbálás" }).click()
      await expect(page.getByRole("button", { name: "Fiók" })).toBeVisible()
    })

    test("a choice made in another tab while the Desk file downloads is kept", async ({ page, desk }) => {
      await authenticate(page.context(), desk.url)
      const other = await page.context().newPage()
      await other.goto(new URL("/login", desk.url).href)

      const download = Promise.withResolvers<undefined>()
      await page.route("**/assets/App-*.js", async route => {
        await download.promise
        await route.fallback()
      })
      const prepared = ["/html/.session", preferencesPath].map(async path => {
        const response = await page.waitForResponse(new URL(path, desk.url).href)
        await response.finished()
      })
      await page.goto(desk.url, { waitUntil: "commit" })
      await Promise.all(prepared)

      // The page has read the saved choice and now waits only for the Desk file.
      const mode = pair.mode === "dark" ? "light" : "dark"
      const change = await page.evaluateHandle(() => ({
        arrived: new Promise(resolve => { window.addEventListener("storage", () => { resolve(true) }, { once: true }) }),
      }))
      await other.evaluate(([key, value]) => { localStorage.setItem(key, value) }, [themeConfig.modeStorageKey, mode] as const)
      await change.evaluate(({ arrived }) => arrived)
      download.resolve(undefined)

      await expect(page.getByRole("button", { name: "Fiók" })).toBeVisible()
      await expect(page.locator("html")).toHaveAttribute("data-mode", mode)
    })
  })
}
