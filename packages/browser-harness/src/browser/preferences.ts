import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import type { Mode } from "@easter-review-desk/theme/config"
import { expect, type Page } from "@playwright/test"
import { mkdir, writeFile } from "node:fs/promises"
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

export const themeControl = (page: Page) => page.getByRole("combobox", { name: "Téma", exact: true })
export const modeControl = (page: Page) => page.getByRole("group", { name: "Mód", exact: true })

export function preferenceResponse(page: Page, method: "GET" | "PATCH") {
  return page.waitForResponse(response => response.request().method() === method &&
    new URL(response.url()).pathname === preferencesPath)
}

async function save(page: Page, choose: () => Promise<void>) {
  const [response] = await Promise.all([preferenceResponse(page, "PATCH"), choose()])
  expect(response.status()).toBe(200)
  await expect(themeControl(page)).toBeEnabled()
}

export async function chooseTheme(page: Page, label: string) {
  await themeControl(page).click()
  await save(page, () => page.getByRole("option", { name: label, exact: true }).click())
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
  const directory = new URL(`../../../../docs/evidence/${config.preferencesEvidence}/`, import.meta.url)
  await mkdir(directory, { recursive: true })
  await writeFile(new URL(name + ".png", directory), image)
}
