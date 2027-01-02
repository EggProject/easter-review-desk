import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import sharp from "sharp"
import { screenText } from "../../fixtures/i18n-screens/extension-screens.ts"
import { compareControls, controlPixels, controlSurface } from "./control-images.ts"

export async function settingsImage(page: Page, language: Language, mode: Mode) {
  await controlSurface(page, language, mode)
  const { options } = screenText[language]
  await expect(page.getByRole("heading", { name: options.heading })).toBeVisible()
  await expect(page.getByRole("textbox", { name: options.address })).toBeVisible()
  const image = await controlPixels(page, 1)
  // The account row replaces the key and has its own instructions. Compare every unchanged region.
  const title = page.locator('[data-slot="card-title"]')
  const address = page.locator('[data-slot="field"]').filter({ has: page.locator("#desk-server-url") })
  const footer = page.locator('[data-slot="card-footer"]')
  return Promise.all([title, address, footer].map(async region => {
    const box = await region.boundingBox()
    if (!box) throw new Error("Missing settings region")
    const { width, height, channels } = image.info
    return sharp(image.data, { raw: { width, height, channels } })
      .extract({
        left: Math.round(box.x), top: Math.round(box.y),
        width: Math.round(box.width), height: Math.round(box.height),
      })
      .raw().toBuffer({ resolveWithObject: true })
  }))
}

export function compareSettings(reference: Awaited<ReturnType<typeof settingsImage>>, next: typeof reference) {
  expect(next).toHaveLength(reference.length)
  for (const [index, original] of reference.entries()) {
    const current = next[index]
    if (!current) throw new Error("Missing settings pixels")
    compareControls(original, current)
  }
}

export async function panelImage(page: Page, language: Language, mode: Mode) {
  await controlSurface(page, language, mode)
  await expect(page.locator('[data-slot="live-panel"]')).toHaveAttribute("data-tab-id", "42")
  const preview = page.locator('[data-mark-id="mark-a"] img')
  await expect(preview).toBeVisible()
  await expect(page.locator('[data-mark-id="mark-a"] img + div')).toBeVisible()
  await expect(page.locator("textarea")).toHaveValue("A")
  const upper = await controlPixels(page, 1)
  const bounds = await preview.evaluate(image => {
    const frame = image.getBoundingClientRect()
    const outline = image.nextElementSibling?.getBoundingClientRect()
    return {
      fillsPanel: document.querySelector("main")?.clientHeight === innerHeight,
      width: frame.width,
      height: frame.height,
      outline: outline && [
        (outline.x - frame.x) / frame.width,
        (outline.y - frame.y) / frame.height,
        outline.width / frame.width,
        outline.height / frame.height,
      ],
    }
  })
  expect(bounds.fillsPanel).toBe(true)
  expect(bounds.width).toBeGreaterThan(0)
  expect(bounds.height).toBeGreaterThan(0)
  expect(bounds.outline).toEqual([0.125, 0.25, 0.5, 0.375])
  await page.locator('[data-slot="assignment"]').evaluate(node => { node.scrollIntoView({ block: "end", behavior: "instant" }) })
  const lower = await controlPixels(page, 1)
  return { upper, lower }
}
