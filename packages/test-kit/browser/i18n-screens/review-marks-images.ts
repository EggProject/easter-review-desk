import { config } from "@easter-review-desk/browser-harness/config"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import { extensionSettings } from "./config.ts"
import { compareControls, controlPixels, controlSurface } from "./control-images.ts"

export type ReviewExample = "marks" | "review"

export async function reviewImages(page: Page, language: Language, mode: Mode, screen: ReviewExample) {
  await controlSurface(page, language, mode)
  if (screen === "marks") {
    await expect(page.getByRole("listitem")).toHaveCount(2)
    return [await controlPixels(page, 0)]
  }

  await expect(page.getByRole("tab")).toHaveCount(4)
  // Fit the whole stacked layout at the side panel width, then verify the desktop split.
  await page.setViewportSize({ width: extensionSettings.panel.width, height: extensionSettings.stackedReviewHeight })
  const separator = page.getByRole("separator")
  await expect(separator).toHaveCount(0)
  const stacked = await controlPixels(page, 0)
  await page.setViewportSize(config.browser.viewport)
  await expect(separator.first()).toBeVisible()
  const wide = await controlPixels(page, 0, config.browser.viewport.width)
  await page.setViewportSize(extensionSettings.panel)
  await expect(separator).toHaveCount(0)
  return [stacked, wide]
}

export function compareReviewImages(original: Awaited<ReturnType<typeof reviewImages>>, current: typeof original) {
  expect(current).toHaveLength(original.length)
  for (const [index, reference] of original.entries()) {
    const next = current[index]
    if (!next) throw new Error("Missing review image")
    compareControls(reference, next)
  }
}
