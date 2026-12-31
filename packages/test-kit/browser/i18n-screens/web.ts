import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { expect, type Page } from "@playwright/test"
import { observe } from "@easter-review-desk/browser-harness/browser/i18n/collect"
import { expectLanguage, saveLanguage } from "../auth-flows/language.ts"
import type { Mode } from "./check.ts"

export const initial = (mode: Mode) => mode === "en" ? "en" : "hu"

export async function prepareWeb(page: Page, deskUrl: string, mode: Mode, clock: string) {
  const language = initial(mode)
  const saved = await page.request.patch(deskUrl + preferencesPath, { data: { language } })
  expect(saved.status()).toBe(200)
  expect(await saved.json()).toMatchObject({ language })
  await page.clock.setFixedTime(new Date(clock))
  await observe(page)
}

export async function switchWeb(page: Page, deskUrl: string, mode: Mode) {
  if (mode !== "live") return
  const root = page.locator("html")
  await expect(root).toHaveAttribute("lang", "hu")
  const original = await page.evaluateHandle(() => document)
  const other = await page.context().newPage()
  try {
    await other.goto(deskUrl)
    await expectLanguage(other, "hu")
    await saveLanguage(other, "en")
    await expect(root).toHaveAttribute("lang", "en")
    expect(await original.evaluate(doc => doc === document)).toBe(true)
  } finally {
    await original.dispose()
    await other.close()
  }
}
