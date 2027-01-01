import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import settings from "@easter-review-desk/i18n/config.json" with { type: "json" }
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import { catalogues } from "../app-routes/decision-language.ts"
import { openControlWeb, withControlExtension } from "../i18n-screens/shared-controls.ts"

// The parser creates the mount point after theme boot, before deferred modules.
// Record the very first label, including text that a later render might replace.
function observeStart(page: Page) {
  return page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const root = document.getElementById("root")
      if (!root) return
      const { theme, mode } = document.documentElement.dataset
      if (!root.hasAttribute("data-early")) {
        root.dataset.early = [theme, mode, root.childElementCount].join("/")
      }
      const button = root.querySelector("button")
      if (button) {
        root.dataset.first = [document.documentElement.lang, button.textContent].join("/")
        observer.disconnect()
      }
    })
    observer.observe(document, { subtree: true, childList: true, characterData: true })
  })
}

export async function checkControlWebBoot(page: Page, path: "/" | "/login" | "/consent") {
  const language = path === "/" ? "hu" : "en"
  await page.emulateMedia({ colorScheme: "dark" })
  await page.addInitScript(({ mode, language }) => {
    localStorage.setItem(mode, "light")
    localStorage.setItem(language, "en")
  }, { mode: themeConfig.modeStorageKey, language: settings.storageKey })
  await observeStart(page)
  const requests = await openControlWeb(page, language, "dark", path)
  const root = page.locator("#root")
  await expect(root).toHaveAttribute("data-early", "eggproject/light/0")
  await expect(root).toHaveAttribute("data-first", language + "/" + catalogues[language].editors.batch.ok)
  await expect(page.locator("html")).toHaveAttribute("data-mode", path === "/" ? "dark" : "light")
  expect(requests.sort()).toEqual(path === "/" ? ["GET " + preferencesPath, "POST /api/html-ticket", "POST /html/.session"] : [])
}

export async function checkControlExtensionBoot() {
  await withControlExtension("en", "light", async (page, url) => {
    await observeStart(page)
    const violations: string[] = []
    page.on("console", message => {
      if (/content security policy/i.test(message.text())) violations.push(message.text())
    })
    await page.goto(url)
    await expect(page.locator("head script").first()).toHaveAttribute("src", "/theme-boot.js")
    await expect(page.locator("script:not([src])")).toHaveCount(0)
    const root = page.locator("#root")
    await expect(root).toHaveAttribute("data-early", "eggproject/light/0")
    await expect(root).toHaveAttribute("data-first", "en/" + catalogues.en.editors.batch.ok)
    expect(violations).toEqual([])
  })
}
