import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Page } from "@playwright/test"
import settings from "@easter-review-desk/i18n/config.json" with { type: "json" }
import { preferenceResponse } from "@easter-review-desk/browser-harness/browser/preferences"

const names = { hu: "Magyar", en: "English" }
const labels = {
  hu: { language: "Nyelv", theme: "Téma", mode: "Mód" },
  en: { language: "Language", theme: "Theme", mode: "Mode" },
}

export const languageControl = (page: Page, language: Language) =>
  page.getByRole("combobox", { name: labels[language].language, exact: true })
export const themeChoice = (page: Page, language: Language) =>
  page.getByRole("combobox", { name: labels[language].theme, exact: true })
export const modeChoice = (page: Page, language: Language) =>
  page.getByRole("group", { name: labels[language].mode, exact: true })

export function cachedLanguage(page: Page) {
  return page.evaluate(key => localStorage.getItem(key), settings.storageKey)
}

export async function expectLanguage(page: Page, language: Language) {
  await expect(page.locator("html")).toHaveAttribute("lang", language)
  await expect(page.locator("#splash")).toHaveCount(0)
  await expect(languageControl(page, language)).toHaveText(names[language])
  await expect(themeChoice(page, language)).toHaveCount(0)
  await expect(modeChoice(page, language)).toBeVisible()
}

export async function selectLanguage(page: Page, language: Language) {
  await languageControl(page, language === "en" ? "hu" : "en").click()
  const options = page.getByRole("option")
  await expect(options).toHaveCount(2)
  for (const name of Object.values(names)) await expect(page.getByRole("option", { name, exact: true })).toBeVisible()
  await page.getByRole("option", { name: names[language], exact: true }).click()
}

export async function saveLanguage(page: Page, language: Language) {
  const [response] = await Promise.all([preferenceResponse(page, "PATCH"), selectLanguage(page, language)])
  expect(response.status()).toBe(200)
  expect(response.request().postDataJSON()).toEqual({ language })
  await expectLanguage(page, language)
  await expect(languageControl(page, language)).toBeEnabled()
  expect(await cachedLanguage(page)).toBe(language)
}
