import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { themeConfig, type Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import sharp from "sharp"
import { controlExamples } from "../../fixtures/i18n-screens/controls.ts"
import { extensionSettings } from "./config.ts"

export async function controlImage(page: Page, language: Language, mode: Mode) {
  await page.setViewportSize(extensionSettings.panel)
  const root = page.locator("html")
  await expect(root).toHaveAttribute("lang", language)
  await expect(root).toHaveAttribute("data-theme", themeConfig.default)
  await expect(root).toHaveAttribute("data-mode", mode)
  await expect(page.locator(".control-example-group[dir=ltr]")).toHaveCount(1)
  await expect(page.locator("[data-example]")).toHaveCount(controlExamples.length)
  expect(await page.locator("[data-example]").evaluateAll(elements =>
    elements.map(element => element.getAttribute("data-example")),
  )).toEqual(controlExamples)
  await page.mouse.move(0, 0)
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].filter(image => image.currentSrc).map(image => image.decode()))
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  // A headed browser can still be painting after layout. Require two identical frames
  // from each page before comparing the two independent renderers.
  const capture = () => page.screenshot({ fullPage: true, animations: "disabled", caret: "hide", scale: "css" })
  let frame = await capture()
  await expect.poll(async () => {
    const next = await capture()
    const stable = frame.equals(next)
    frame = next
    return stable
  }).toBe(true)
  return sharp(frame).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
}

type ControlImage = Awaited<ReturnType<typeof controlImage>>

export function compareControls(reference: ControlImage, current: ControlImage) {
  expect([current.info.width, current.info.height]).toEqual([reference.info.width, reference.info.height])
  expect(current.data.equals(reference.data), "The complete controls page must have identical pixels").toBe(true)
}
