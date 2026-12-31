import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config } from "@easter-review-desk/browser-harness/config"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Browser, type Locator, type Page } from "@playwright/test"
import { decodeArrivalReport } from "./intake.ts"

export async function openDesk(page: Page, origin: string, probeBase: string): Promise<void> {
  await page.emulateMedia({ colorScheme: config.rendering.colorScheme })
  await page.goto(`${origin}${probeBase}index.html?desk=arrival-notification`)
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
}

export function waitingBadge(page: Page): Locator {
  return page
    .locator('[data-sidebar="menu-item"]')
    .filter({ hasText: "Várakozók" })
    .locator('[data-sidebar="menu-badge"]')
    .first()
}

export function arrivalToast(page: Page, description: string): Locator {
  return page
    .locator('[data-slot="toast"]')
    .filter({ hasText: "Új tétel érkezett" })
    .filter({ hasText: description })
}

export async function capture(page: Page, directory: string, name: string, cssWidth: number): Promise<void> {
  expect(page.viewportSize()?.width, "Screenshot width in CSS pixels").toBe(cssWidth)
  expect(await page.evaluate(() => window.devicePixelRatio), "Screenshot device pixel ratio").toBe(config.browser.deviceScaleFactor)
  await page.addStyleTag({
    content: "* { transition-duration: 0s !important; animation-duration: 0s !important; }",
  })
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  const evidenceFolder = fileURLToPath(new URL(`../../../../docs/evidence/${directory}`, import.meta.url))
  await mkdir(evidenceFolder, { recursive: true })
  await page.screenshot({ path: join(evidenceFolder, name) })
}

export function waitForArrivalReport(page: Page): Promise<{ status: number; report: ReturnType<typeof decodeArrivalReport> }> {
  const requestPromise = page.waitForRequest(
    (request) =>
      request.method() === "POST" && new URL(request.url()).pathname === "/api/events/arrival"
  )
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/events/arrival"
  )
  return Promise.all([requestPromise, responsePromise]).then(([request, response]) => {
    const data: unknown = JSON.parse(request.postData() ?? "null")
    return { status: response.status(), report: decodeArrivalReport(data) }
  })
}

export async function withForegroundWindow(
  browser: Browser, run: (page: Page) => Promise<void>
): Promise<void> {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await page.route("**/*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><title>Foreground</title><input id="foreground-marker" />',
      })
    )
    await page.goto("http://foreground.invalid/")
    await page.locator("#foreground-marker").focus()
    await page.bringToFront()
    expect(await rendered(page, () => page.evaluate(() => document.hasFocus()), matches(true))).toBe(true)
    await run(page)
  } finally {
    await context.close()
  }
}

export async function expectForegroundWindow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.hasFocus()), "foreground window keeps focus").toBe(true)
  expect(await page.evaluate(() => document.activeElement?.id), "foreground control stays focused").toBe(
    "foreground-marker"
  )
}
