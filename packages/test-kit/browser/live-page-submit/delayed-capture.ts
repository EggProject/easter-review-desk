import { contains, matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, type Page } from "@playwright/test"
import { readMarks } from "./harness.ts"
import type { Panel } from "./panel.ts"

export async function checkDelayedCapture(page: Page, panel: Panel, selector: string): Promise<void> {
  const originalUrl = page.url()
  await panel.evaluate(`(() => {
    const ready = Promise.withResolvers()
    globalThis.draftDecoded = ready.promise
    const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = async function () {
      HTMLImageElement.prototype.decode = decode
      await decode.call(this)
      await new Promise((resolve) => {
        globalThis.finishDraftCapture = resolve
        ready.resolve(typeof globalThis.finishDraftCapture === "function")
      })
    }
  })()`)
  await panel.clickText("Jelölés rajzolása")
  expect(await rendered(panel, () => panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\')?.textContent'), matches("Jelölés rajzolása")))
    .toBe("Jelölés rajzolása")
  const overlay = page.locator("desk-marks-layer")
  await expect(overlay).toHaveCSS("opacity", "1")
  await page.locator(selector).click()
  expect(await panel.evaluate("globalThis.draftDecoded")).toBe(true)
  await expect(overlay).toHaveCSS("opacity", "0")

  await page.evaluate(() => { history.pushState(null, "", "#new-draft") })
  expect(await rendered(panel, () => panel.evaluate("document.body.innerText"), contains(`${originalUrl}#new-draft`))).toContain(`${originalUrl}#new-draft`)
  await panel.evaluate("globalThis.finishDraftCapture()")
  await expect(overlay).toHaveCSS("opacity", "1")
  expect(await readMarks(panel)).toEqual([])

  await panel.clickText("Jelölés rajzolása")
  expect(await rendered(panel, () => panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\')?.textContent'), matches("Jelölés rajzolása")))
    .toBe("Jelölés rajzolása")
  await panel.evaluate(`(() => {
    const refresh = Promise.withResolvers()
    globalThis.refreshStarted = refresh.promise
    const query = chrome.tabs.query
    chrome.tabs.query = async function (...args) {
      chrome.tabs.query = query
      await new Promise((resolve) => { globalThis.finishDraftRefresh = resolve; refresh.resolve() })
      return query.apply(this, args)
    }
  })()`)
  await page.evaluate((url) => { history.replaceState(null, "", url) }, originalUrl)
  await panel.evaluate("globalThis.refreshStarted")
  expect(await panel.evaluate("typeof globalThis.finishDraftRefresh")).toBe("function")
  // A refresh closes the panel's port, so the page stops marking and the click leaves no mark.
  await page.locator(selector).click()
  await expect(overlay).toHaveCSS("opacity", "1")
  await panel.evaluate("globalThis.finishDraftRefresh()")
  expect(await rendered(panel, () => panel.evaluate('document.querySelector("[data-slot=panel-header] p")?.textContent'), matches(originalUrl)))
    .toBe(originalUrl)
  expect(await readMarks(panel)).toEqual([])
}
