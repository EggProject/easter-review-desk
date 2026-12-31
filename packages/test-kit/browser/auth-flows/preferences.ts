import { preferencesPath, type Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, test as base, type Page } from "@playwright/test"
import { config } from "@easter-review-desk/browser-harness/config"
import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { modeControl, preferenceEvidence } from "@easter-review-desk/browser-harness/browser/preferences"
import { startProductionDesk } from "../live-page-submit/service.ts"

type Desk = Awaited<ReturnType<typeof startProductionDesk>>

export const test = base.extend<{ desk: Desk, signedIn: Page }>({
  desk: async ({}, use) => {
    const desk = await startProductionDesk()
    try {
      await use(desk)
    } finally {
      await desk.stop()
    }
  },
  signedIn: async ({ page, desk }, use) => {
    await authenticate(page.context(), desk.url)
    await page.goto(desk.url)
    await interactive(page)
    await use(page)
  },
})

export async function interactive(page: Page) {
  await expect(modeControl(page)).toBeVisible()
  await expect(page.locator("#splash")).toHaveCount(0)
}

export function cached(page: Page) {
  return page.evaluate(({ storageKey, modeStorageKey }) => ({
    theme: localStorage.getItem(storageKey), mode: localStorage.getItem(modeStorageKey),
  }), { storageKey: themeConfig.storageKey, modeStorageKey: themeConfig.modeStorageKey })
}

export async function setCache(page: Page, values: Pick<Preferences, "theme" | "mode">) {
  await page.evaluate(({ storageKey, modeStorageKey, theme, mode }) => {
    if (theme !== null) localStorage.setItem(storageKey, theme)
    if (mode !== null) localStorage.setItem(modeStorageKey, mode)
  }, { storageKey: themeConfig.storageKey, modeStorageKey: themeConfig.modeStorageKey, ...values })
}

export async function saved(page: Page) {
  const response = await page.request.get(new URL(preferencesPath, page.url()).href)
  expect(response.status()).toBe(200)
  expect(response.headers()["cache-control"]).toBe("no-store")
  const data: unknown = await response.json()
  return data
}

export async function capture(page: Page, name: string) {
  await preferenceEvidence(name, await page.screenshot({ animations: config.rendering.animations, caret: config.caret }))
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Fiók", exact: true }).click()
  await page.getByRole("button", { name: "Kijelentkezés", exact: true }).click()
  await expect(page.getByLabel("Jelszó")).toBeVisible()
}
