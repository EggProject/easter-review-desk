import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { themeConfig, type Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import sharp from "sharp"
import { controlExamples } from "../../fixtures/i18n-screens/controls.ts"
import { extensionSettings } from "./config.ts"

export async function controlSurface(page: Page, language: Language, mode: Mode) {
  expect(page.viewportSize()).toEqual(extensionSettings.panel)
  await expect(page.locator("#splash")).toHaveCount(0)
  const root = page.locator("html")
  await expect(root).toHaveAttribute("lang", language)
  await expect(root).toHaveAttribute("data-theme", themeConfig.default)
  await expect(root).toHaveAttribute("data-mode", mode)
}

export async function controlImage(page: Page, language: Language, mode: Mode) {
  await controlSurface(page, language, mode)
  await expect(page.locator(".control-example-group[dir=ltr]")).toHaveCount(1)
  await expect(page.locator("[data-example]")).toHaveCount(controlExamples.length)
  expect(await page.locator("[data-example]").evaluateAll(elements =>
    elements.map(element => element.getAttribute("data-example")),
  )).toEqual(controlExamples)
  await expect(page.getByRole("slider")).toBeVisible()
  // Both wordmarks have light and dark artwork. The comparison also includes the square mark.
  return controlPixels(page, 5)
}

export async function controlPixels(page: Page, expectedLogos: number, expectedWidth = extensionSettings.panel.width) {
  await page.mouse.move(0, 0)
  const ready = await page.evaluate(async () => {
    // Force layout at the final viewport before waiting for the fonts it selected.
    const width = document.documentElement.clientWidth
    await document.fonts.ready
    const images = [...document.images].filter(image => image.currentSrc)
    type LogoImage = SVGImageElement & Pick<HTMLImageElement, "decode">
    const logos = [...document.querySelectorAll<LogoImage>("svg image")]
    await Promise.all([...images, ...logos].map(image => image.decode()))
    const transitions = document.getAnimations().filter(animation => animation.effect?.getTiming().iterations !== Infinity)
    await Promise.all(transitions.map(animation => animation.finished))
    return {
      stableWidth: document.documentElement.clientWidth === width && width === window.innerWidth,
      fits: document.documentElement.scrollWidth <= window.innerWidth,
      fonts: document.fonts.status,
      logos: logos.length,
    }
  })
  expect(ready).toEqual({ stableWidth: true, fits: true, fonts: "loaded", logos: expectedLogos })
  const frame = await page.screenshot({ fullPage: true, animations: "disabled", caret: "hide", scale: "css" })
  const image = await sharp(frame).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  expect(image.info.width).toBe(expectedWidth)
  expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(image.info.width)
  return image
}

type ControlImage = Awaited<ReturnType<typeof controlImage>>

export function compareControls(reference: ControlImage, current: ControlImage) {
  expect([current.info.width, current.info.height, current.info.channels]).toEqual([
    reference.info.width, reference.info.height, reference.info.channels,
  ])
  if (current.data.equals(reference.data)) return
  const { channels, width } = reference.info
  let different = 0
  let first = -1
  for (let offset = 0; offset < reference.data.length; offset += channels) {
    if (reference.data.subarray(offset, offset + channels).equals(current.data.subarray(offset, offset + channels))) continue
    if (first === -1) first = offset / channels
    different++
  }
  const point = [first % width, Math.floor(first / width)]
  expect(different, "First differing controls pixel at " + point.join(", ")).toBe(0)
}
