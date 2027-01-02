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
  // Only the instructions and the key / sign-in row have different content.
  // Align the full-width bands on these two rows, including the card edges and spacing.
  const box = async (selector: string) => {
    const bounds = await page.locator(selector).boundingBox()
    if (!bounds) throw new Error("Missing settings region " + selector)
    return bounds
  }
  const pageBounds = await box("main")
  const description = await box('[data-slot="card-description"]')
  const address = await box('[data-slot="field"]:has(#desk-server-url)')
  const action = await box('[data-slot="field"]:has(input[type="password"]), [data-slot="card-content"] button')
  const footer = await box('[data-slot="card-footer"]')
  const { width, height, channels } = image.info
  const band = (from: number, until: number) => sharp(image.data, { raw: { width, height, channels } })
    .extract({ left: 0, top: Math.round(from), width, height: Math.round(until) - Math.round(from) })
    .raw().toBuffer({ resolveWithObject: true })

  return {
    layout: {
      description: [description.x, description.y, description.width],
      address: [address.x, address.y - description.y - description.height, address.width, address.height],
      action: [action.x, action.y - address.y - address.height],
      footer: [footer.x, footer.y - action.y - action.height, footer.width, footer.height],
    },
    heading: await band(0, description.y),
    server: await band(description.y + description.height, action.y),
    actions: await band(action.y + action.height, pageBounds.y + pageBounds.height),
  }
}

export function compareSettings(reference: Awaited<ReturnType<typeof settingsImage>>, next: typeof reference) {
  expect(next.layout).toEqual(reference.layout)
  compareControls(reference.heading, next.heading)
  compareControls(reference.server, next.server)
  compareControls(reference.actions, next.actions)
}

export async function panelPixels(page: Page) {
  const viewport = page.locator('[data-slot="scroll-area-viewport"]')
  const overflow = await viewport.evaluate(async element => {
    await Promise.all([...document.images].filter(image => image.currentSrc).map(image => image.decode()))
    await document.fonts.ready
    return element.scrollHeight - element.clientHeight
  })
  // The thumb is laid out by the scroll area's resize observer after the preview loads.
  await expect(viewport).toHaveCSS("--scroll-area-overflow-y-end", String(overflow) + "px")
  return controlPixels(page, 1)
}

export async function panelImage(page: Page, language: Language, mode: Mode) {
  await controlSurface(page, language, mode)
  await expect(page.locator('[data-slot="live-panel"]')).toHaveAttribute("data-tab-id", "42")
  const preview = page.locator('[data-mark-id="mark-a"] img')
  await expect(preview).toBeVisible()
  await expect(page.locator('[data-mark-id="mark-a"] img + div')).toBeVisible()
  await expect(page.locator("textarea")).toHaveValue("A")
  const upper = await panelPixels(page)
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
