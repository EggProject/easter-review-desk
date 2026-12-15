import { expect, type Page } from "@playwright/test"
import { readMarks } from "./harness.ts"
import type { Panel } from "./panel.ts"

export async function checkDelayedCapture(page: Page, panel: Panel, selector: string): Promise<void> {
  const originalUrl = page.url()
  await panel.evaluate(`(() => {
    const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = async function () {
      HTMLImageElement.prototype.decode = decode
      await decode.call(this)
      await new Promise((resolve) => { globalThis.finishDraftCapture = resolve })
    }
  })()`)
  await panel.clickText("Jelölés rajzolása")
  await expect.poll(() => panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\')?.textContent'))
    .toBe("Jelölés rajzolása")
  const overlay = page.locator("desk-marks-layer")
  await expect.poll(async () => {
    if (await panel.evaluate('typeof globalThis.finishDraftCapture') === "function") return true
    if (await overlay.evaluate((layer) => getComputedStyle(layer).opacity) === "1") {
      await page.locator(selector).click()
    }
    return false
  }).toBe(true)
  await expect(overlay).toHaveCSS("opacity", "0")

  await page.evaluate(() => { history.pushState(null, "", "#new-draft") })
  await expect.poll(() => panel.evaluate("document.body.innerText")).toContain(`${originalUrl}#new-draft`)
  await panel.evaluate("globalThis.finishDraftCapture()")
  await expect(overlay).toHaveCSS("opacity", "1")
  expect(await readMarks(panel)).toEqual([])

  await panel.clickText("Jelölés rajzolása")
  await expect.poll(() => panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\')?.textContent'))
    .toBe("Jelölés rajzolása")
  await panel.evaluate(`(() => {
    const query = chrome.tabs.query
    const send = chrome.tabs.sendMessage
    chrome.tabs.query = async function (...args) {
      chrome.tabs.query = query
      await new Promise((resolve) => { globalThis.finishDraftRefresh = resolve })
      return query.apply(this, args)
    }
    chrome.tabs.sendMessage = async function (tabId, message) {
      const result = await send.call(this, tabId, message)
      if (message.live === "discarded") {
        chrome.tabs.sendMessage = send
        globalThis.discardedDuringRefresh = true
      }
      return result
    }
  })()`)
  await page.evaluate((url) => { history.replaceState(null, "", url) }, originalUrl)
  await expect.poll(() => panel.evaluate("typeof globalThis.finishDraftRefresh")).toBe("function")
  await page.locator(selector).click()
  await expect.poll(() => panel.evaluate("globalThis.discardedDuringRefresh")).toBe(true)
  await expect(overlay).toHaveCSS("opacity", "1")
  await panel.evaluate("globalThis.finishDraftRefresh()")
  await expect.poll(() => panel.evaluate('document.querySelector("[data-slot=panel-header] p")?.textContent'))
    .toBe(originalUrl)
  expect(await readMarks(panel)).toEqual([])
}
