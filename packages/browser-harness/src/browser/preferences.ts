import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { themeConfig, type Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, test, type Page } from "@playwright/test"
import { config } from "../config.ts"
import { type Reader, signIn } from "./login.ts"

export function waitForTheme(page: Page, theme: string, mode: Mode) {
  return page.evaluate(({ theme, mode }) => new Promise<void>(resolve => {
    const root = document.documentElement
    const observer = new MutationObserver(check)
    function check() {
      if (root.dataset.theme === theme && root.dataset.mode === mode) {
        observer.disconnect()
        resolve()
      }
    }
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme", "data-mode"] })
    check()
  }), { theme, mode })
}

export const themeControl = (page: Page) => page.getByRole("combobox", { name: /^(Téma|Theme)$/, includeHidden: true })
export const languageSelector = (page: Page) => page.getByRole("combobox", { name: /^(Nyelv|Language)$/ })
export const modeControl = (page: Page) => page.getByRole("group", { name: "Mód", exact: true })

export function preferenceResponse(page: Page, method: "GET" | "PATCH") {
  return page.waitForResponse(response => response.request().method() === method &&
    new URL(response.url()).pathname === preferencesPath)
}

async function save(page: Page, choose: () => Promise<void>) {
  const [response] = await Promise.all([preferenceResponse(page, "PATCH"), choose()])
  expect(response.status()).toBe(200)
  await expect(languageSelector(page)).toBeEnabled()
}

// Seed a previously saved account through the real preferences API.
export async function saveRegisteredTheme(page: Page) {
  const { storageKey, default: theme } = themeConfig
  const response = await page.request.patch(new URL(preferencesPath, page.url()).href, {
    headers: { origin: new URL(page.url()).origin }, data: { theme },
  })
  expect(response.status()).toBe(200)
  expect(await response.json()).toMatchObject({ theme })
  await page.evaluate(({ storageKey, theme }) => { localStorage.setItem(storageKey, theme) }, { storageKey, theme })
}

export async function expectNoThemeSelector(page: Page) {
  await expect(themeControl(page)).toHaveCount(0)
  const footer = page.locator('[data-slot="sidebar-footer"]')
  await expect(footer.getByRole("combobox", { includeHidden: true })).toHaveCount(1)
  await expect(footer.locator("select")).toHaveCount(0)
  await expect(footer.getByText(/^(Téma|Theme|Klasszikus|Classic|EggProject)$/)).toHaveCount(0)
  expect(await footer.ariaSnapshot()).not.toMatch(/Téma|Theme|Klasszikus|Classic|EggProject/)
  const mode = footer.getByRole("button", { pressed: true })
  await mode.focus()
  await page.keyboard.press("Tab")
  await expect(languageSelector(page)).toBeFocused()
  await page.keyboard.press("Shift+Tab")
  await expect(mode).toBeFocused()
}

export async function chooseMode(page: Page, label: "Sötét" | "Világos" | "Rendszer") {
  await save(page, () => modeControl(page).getByText(label, { exact: true }).click())
}

export async function userWithKey(
  page: Page, desk: { store: string, url: string }, createReader: (store: string, origin: string) => Reader,
) {
  const user = createReader(desk.store, desk.url)
  // Chrome draws a tab in the background once a second, and a click waits for two frames.
  await page.bringToFront()
  await page.goto(desk.url)
  await signIn(page, user)
  await page.getByRole("button", { name: "Fiók", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Kulcs neve").fill("Chrome")
  await dialog.getByRole("button", { name: "Kulcs létrehozása" }).click()
  const key = await dialog.getByLabel("Új API-kulcs").inputValue()
  expect(key.length).toBeGreaterThan(0)
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  return { user, key }
}

export async function preferenceEvidence(name: string, image: Buffer) {
  await test.info().attach(config.preferencesEvidence + "-" + name, { body: image, contentType: "image/png" })
}
