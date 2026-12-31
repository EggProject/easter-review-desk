import { createReader } from "../../../../scripts/browser/accounts.mts"
import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import language from "@easter-review-desk/i18n/config.json" with { type: "json" }
import { modes, themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import {
  chooseMode, preferenceResponse, saveRegisteredTheme, userWithKey, waitForTheme,
} from "@easter-review-desk/browser-harness/browser/preferences"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { cacheKeys, connect, expectAppearance, panelUrl, test } from "./preferences-fixture.ts"
import { dockedPanel, expectLive } from "./preferences-live.ts"
import { missNotification, reopenBeforeMain } from "./preferences-network.ts"

declare const chrome: { storage: { local: { set(values: Record<string, string>): Promise<void> } } }

test("a retired theme preserves the saved light mode and English from the first extension content", async ({ loaded, options }) => {
  const { storageKey, modeStorageKey } = themeConfig
  await options.evaluate(async ({ storageKey, modeStorageKey, languageKey }) => {
    localStorage.setItem(storageKey, "klasszikus")
    localStorage.setItem(modeStorageKey, "light")
    await chrome.storage.local.set({ [languageKey]: "en" })
  }, { storageKey, modeStorageKey, languageKey: language.storageKey })
  for (const [url, label] of [[options.url(), "Connect to Review Desk"], [panelUrl(loaded), "Draw a mark"]] as const) {
    const page = await loaded.context.newPage()
    await withRelease(async () => {
      await page.addInitScript(label => {
        const observer = new MutationObserver(() => {
          const root = document.documentElement
          const text = document.getElementById("root")?.innerText.trim()
          if (!text) return
          observer.disconnect()
          performance.mark("first-content", { detail: {
            theme: root.dataset.theme, mode: root.dataset.mode, language: root.lang, translated: text.includes(label),
          } })
        })
        observer.observe(document, { childList: true, subtree: true, characterData: true })
      }, label)
      await page.goto(url)
      await expect(page.getByText(label, { exact: true })).toBeVisible()
      const first = await page.evaluate(() => performance.getEntriesByName("first-content", "mark")
        .map((entry): unknown => entry instanceof PerformanceMark ? entry.detail : null))
      expect(first).toEqual([{ theme: "eggproject", mode: "light", language: "en", translated: true }])
      await expectAppearance(page, "eggproject", "light", ["klasszikus", "light"])
    }, () => page.close())
  }
})

test("the docked panel and options connect in place, then follow Desk edits without panel interaction",
  async ({ service, loaded, desk, options }) => {
    const { key } = await userWithKey(desk, service, createReader)
    await saveRegisteredTheme(desk)
    await chooseMode(desk, "Világos")
    await dockedPanel(loaded, options, service.url, async (panel, reads) => {
      await expectLive(panel, options, "eggproject", "dark", "disconnected")
      // One GET on the connection change and one on the first snapshot.
      const [initial] = await Promise.all([reads(2), connect(options, service.url, key)])
      expect(initial).toEqual([200, 200])
      await expectLive(panel, options, "eggproject", "light")
      await desk.bringToFront()
      for (const [choose, theme, mode, evidence] of [
        [() => chooseMode(desk, "Sötét"), "eggproject", "dark", "eggproject-dark"],
        [() => chooseMode(desk, "Rendszer"), "eggproject", "light", undefined],
        [() => chooseMode(desk, "Világos"), "eggproject", "light", "eggproject-light"],
      ] as const) {
        const [response] = await Promise.all([reads(1), choose()])
        expect(response).toEqual([200])
        await expectLive(panel, options, theme, mode, evidence, evidence === undefined ? "system" : mode)
      }
    })
  })

async function saveDark(desk: Page, options: Page, key: string, url: string) {
  await saveRegisteredTheme(desk)
  await chooseMode(desk, "Sötét")
  await connect(options, url, key)
  await expectAppearance(options, "eggproject", "dark", ["eggproject", "dark"])
}

for (const system of modes) {
  test(`replacing the API key forgets the first user and follows the second on a ${system} system`,
    async ({ service, loaded, desk, options, page: second }) => {
      const first = await userWithKey(desk, service, createReader)
      const next = await userWithKey(second, service, createReader)
      await saveDark(desk, options, first.key, service.url)
      const panel = await loaded.context.newPage()
      await Promise.all([panel, options].map(page => page.emulateMedia({ colorScheme: system })))
      const [initial] = await Promise.all([preferenceResponse(panel, "GET"), panel.goto(panelUrl(loaded))])
      expect(initial.status()).toBe(200)
      await expectAppearance(panel, "eggproject", "dark", ["eggproject", "dark"])
      const [fresh] = await Promise.all([
        panel.waitForResponse(response => response.url().endsWith(preferencesPath) &&
          response.request().headers()["x-api-key"] === next.key),
        connect(options, service.url, next.key),
      ])
      expect(await fresh.json()).toEqual({ theme: null, mode: null, language: null })
      for (const page of [panel, options]) {
        await expect(page.locator("html")).toHaveAttribute("lang", "hu")
        await expect(page.locator("html")).toHaveAttribute("data-system-mode", "")
        await expectAppearance(page, "eggproject", system, [null, "system"])
      }
      const manual = system === "light" ? "dark" : "light"
      await saveRegisteredTheme(second)
      await chooseMode(second, manual === "light" ? "Világos" : "Sötét")
      for (const page of [panel, options]) await expectAppearance(page, "eggproject", manual, ["eggproject", manual])
    })
}

test("reopening a synchronized panel uses the cache before the main script runs",
  async ({ service, loaded, desk, options }) => {
    const { key } = await userWithKey(desk, service, createReader)
    await saveDark(desk, options, key, service.url)
    const panel = await loaded.context.newPage()
    const address = panelUrl(loaded)
    const [response] = await Promise.all([preferenceResponse(panel, "GET"), panel.goto(address)])
    expect(response.status()).toBe(200)
    await expectAppearance(panel, "eggproject", "dark", ["eggproject", "dark"])
    const background = await panel.evaluate(() => getComputedStyle(document.body).backgroundColor)
    await panel.close()
    await reopenBeforeMain(await loaded.context.newPage(), address, background)
  })

test("a snapshot catches up with a Desk edit made while the event stream is disconnected",
  async ({ service, loaded, desk, options }) => {
    const { key } = await userWithKey(desk, service, createReader)
    await saveDark(desk, options, key, service.url)
    await options.close()
    const panel = await loaded.context.newPage()
    await missNotification(panel, panelUrl(loaded), service.url, async () => {
      await desk.bringToFront()
      await chooseMode(desk, "Világos")
    })
  })

test("null preferences preserve the cache and use EggProject for a retired theme", async ({ service, loaded, desk, options }) => {
  const { key } = await userWithKey(desk, service, createReader)
  await connect(options, service.url, key)
  await waitForTheme(options, "eggproject", "light")
  await writeCache(options, true)
  await options.close()
  const panel = await loaded.context.newPage()
  const [response] = await Promise.all([preferenceResponse(panel, "GET"), panel.goto(panelUrl(loaded))])
  expect(await response.json()).toEqual({ theme: null, mode: null, language: null })
  await expectAppearance(panel, "eggproject", "dark", ["klasszikus", "dark"])
})

async function writeCache(page: Page, cached: boolean) {
  await page.evaluate(({ keys, cached }) => {
    keys.forEach((key, index) => {
      if (cached) localStorage.setItem(key, index === 0 ? "klasszikus" : "dark")
      else localStorage.removeItem(key)
    })
  }, { keys: cacheKeys, cached })
}

for (const failure of ["missing key", "revoked key", "stopped server"]) {
  test(`an unavailable preference with a ${failure} preserves the cache and leaves a usable panel`,
    async ({ service, loaded, desk, options }) => {
      let key = ""
      if (failure !== "missing key") {
        key = (await userWithKey(desk, service, createReader)).key
        if (failure === "revoked key") {
          await desk.getByRole("button", { name: "Fiók" }).click()
          await desk.getByRole("button", { name: "Visszavonás" }).click()
          await expect(desk.getByText("Chrome", { exact: true })).toHaveCount(0)
        }
        await desk.close()
      }
      if (failure === "stopped server") await service.stop()
      await connect(options, service.url, key)
      for (const system of modes) {
        for (const cached of [false, true]) {
          await writeCache(options, cached)
          const panel = await loaded.context.newPage()
          await withRelease(async () => {
            await Promise.all([panel, options].map(async page => {
              await page.emulateMedia({ colorScheme: system })
              const address = page === panel ? panelUrl(loaded) : options.url()
              const navigation = () => page.goto(address)
              if (failure === "revoked key") {
                const [response] = await Promise.all([preferenceResponse(page, "GET"), navigation()])
                expect(response.status()).toBe(401)
              } else if (failure === "stopped server") {
                const [request] = await Promise.all([
                  page.waitForEvent("requestfailed", request => request.url() === service.url + preferencesPath),
                  navigation(),
                ])
                expect(request.failure()?.errorText).toContain("ERR_CONNECTION_REFUSED")
              } else await navigation()
            }))
            const message = failure === "stopped server" ? "nem érhető el" : "HTTP 401"
            await expect(panel.locator("[data-choices-status=error]")).toContainText(message)
            await expect(options.getByLabel("A Desk szerver címe")).toHaveValue(service.url)
            for (const page of [panel, options]) {
              await expectAppearance(page, "eggproject", "dark",
                cached ? ["klasszikus", "dark"] : [null, null])
            }
            await panel.locator("#session-select").click()
            await expect(panel.getByRole("option", { name: "Nincs megadva" })).toBeVisible()
          }, () => panel.close())
        }
      }
    })
}
