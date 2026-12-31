import { config as shared } from "@easter-review-desk/browser-harness/config"
import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"

export const plusButtonName = "Mennyiség növelése: Kerámia bögre"

const fixedClock = new Date("2026-01-01T00:00:00.000Z")

export async function openCart(page: Page, url: string): Promise<void> {
  await page.clock.setFixedTime(fixedClock)
  await page.goto(url)
}

export async function expectPinnedViewport(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    ratio: window.devicePixelRatio,
  }))
  expect(metrics).toEqual({ ...shared.browser.viewport, ratio: shared.browser.deviceScaleFactor })
}

export async function activateMugPlus(page: Page): Promise<void> {
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  const plus = page.getByRole("button", { name: plusButtonName, exact: true })
  await expect(plus).toBeFocused()
  await page.keyboard.press("Enter")
}

export async function expectCartState(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: plusButtonName, exact: true })).toBeFocused()
  const mugRow = page.locator("#row-mug")
  await expect(mugRow.locator("[data-quantity]")).toHaveText("2")
  await expect(mugRow.locator("[data-row-total]")).toHaveText("6 980 Ft")
  await expect(page.locator("[data-total]")).toHaveText("21 460 Ft")
}
