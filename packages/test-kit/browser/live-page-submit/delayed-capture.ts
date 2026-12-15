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
  await page.locator(selector).click()
  await expect.poll(() => panel.evaluate('typeof globalThis.finishDraftCapture')).toBe("function")
  const overlay = page.locator("desk-marks-layer")
  await expect(overlay).toHaveCSS("opacity", "0")

  await page.evaluate(() => { history.pushState(null, "", "#new-draft") })
  await expect.poll(() => panel.evaluate("document.body.innerText")).toContain(`${originalUrl}#new-draft`)
  await panel.evaluate("globalThis.finishDraftCapture()")
  await expect(overlay).toHaveCSS("opacity", "1")
  expect(await readMarks(panel)).toEqual([])

  await page.evaluate((url) => { history.replaceState(null, "", url) }, originalUrl)
  await expect.poll(() => panel.evaluate('document.querySelector("[data-slot=panel-header] p")?.textContent'))
    .toBe(originalUrl)
}
