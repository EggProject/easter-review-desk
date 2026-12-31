import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { deskConditions } from "@easter-review-desk/browser-harness/config"
import { regionalOptions, screenshotAnimations } from "../../playwright.config.ts"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { config } from "@easter-review-desk/browser-harness/config"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { pinTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { readBreadcrumbPage, readRowIds, readSelectedId } from "../inbox/read.ts"
import { decodeSavedDecision, type SavedDecision } from "@easter-review-desk/test-fixtures/browser/app-routes/api"

export async function expectScreen(page: Page, title: string): Promise<void> {
  await page.locator('header [data-slot="breadcrumb-page"]').waitFor({ state: "visible" })
  expect(await rendered(page, async () => readBreadcrumbPage(page), matches(title))).toBe(title)
}

export async function readActiveMenuLabels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    return [...document.querySelectorAll<HTMLElement>('[data-sidebar="menu-button"]')]
      .filter((button) => button.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
      .filter((button) => {
        const active = button.getAttribute("data-active")
        return active !== null && active !== "false"
      })
      .map((button) => button.innerText.trim())
  })
}

export async function readMenuLabels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    return [...document.querySelectorAll<HTMLElement>('[data-sidebar="menu-button"]')]
      .filter((button) => button.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
      .map((button) => button.innerText.trim())
  })
}

export async function readColumnLabels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    return [...document.querySelectorAll('section[aria-label="Döntések"] thead th')]
      .map((cell) => (cell instanceof HTMLElement ? cell.innerText.trim() : ""))
  })
}

interface DecisionRow {
  readonly id: string
  readonly outcome: string
  readonly option: string
  readonly reviewTitle: string
  readonly issueKey: string
  readonly sessionId: string
  readonly note: string
}

export async function readDecisionRows(page: Page): Promise<DecisionRow[]> {
  return page.evaluate(() => {
    const section = document.querySelector('section[aria-label="Döntések"]')
    if (!(section instanceof HTMLElement)) return []
    return [...section.querySelectorAll("tbody tr")].map((row) => {
      const cells = [...row.querySelectorAll("td")].map((cell) =>
        cell instanceof HTMLElement ? cell.innerText.trim() : ""
      )
      const id = row.querySelector("[aria-label$='részletei']")?.textContent.trim() ?? ""
      const decisionCell = row.querySelectorAll("td")[1]
      const outcome = decisionCell?.querySelector('[data-slot="badge"]')?.textContent.trim() ?? ""
      const option = (decisionCell?.innerText ?? "").split("\n").map((line) => line.trim()).filter((line) => line !== "" && line !== outcome).join(" ")
      return {
        id,
        outcome,
        option,
        reviewTitle: cells[2] ?? "",
        issueKey: cells[3] ?? "",
        sessionId: cells[4] ?? "",
        note: cells[6] ?? "",
      }
    })
  })
}

export async function waitForDecisionRows(page: Page, ids: readonly string[]): Promise<DecisionRow[]> {
  expect(await rendered(page, async () => (await readDecisionRows(page)).map(({ id }) => id), matches([...ids]))).toEqual([...ids])
  return readDecisionRows(page)
}

export async function clickMenuLabel(page: Page, label: string): Promise<void> {
  await page.locator('[data-sidebar="menu-button"]').filter({ hasText: label }).first().click()
}

export async function expectCleanViewer(page: Page, title: string): Promise<void> {
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible()
  for (const placeholder of [
    "Ez a tétel nem található",
    "A HTML csomag belépési oldala nem érhető el",
    "Ezen a szélességen nincs kép",
    "Nincs megjeleníthető kép",
  ]) {
    await expect(page.getByText(placeholder, { exact: true })).toHaveCount(0)
  }
}

export async function capture(page: Page, name: string, width: number, folder: string): Promise<void> {
  expect(page.viewportSize()?.width, "Screenshot width in CSS pixels").toBe(width)
  expect(await page.evaluate(() => window.devicePixelRatio), "Screenshot device pixel ratio").toBe(config.browser.deviceScaleFactor)
  await mkdir(folder, { recursive: true })
  await page.addStyleTag({
    content: "* { transition-duration: 0s !important; animation-duration: 0s !important; }",
  })
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.screenshot({ path: join(folder, name) })
}

interface DeskConditions {
  readonly width: number
  readonly height: number
  readonly colorScheme: "light" | "dark"
}

export async function openDeskPage(
  page: Page,
  url: string,
  conditions: DeskConditions = deskConditions
): Promise<void> {
  const { width, height, colorScheme } = conditions
  await page.emulateMedia({ colorScheme })
  await page.setViewportSize({ width, height })
  await page.goto(url)
}

export async function waitForInboxRows(page: Page, ids: readonly string[]): Promise<void> {
  expect(await rendered(page, async () => readRowIds(page), matches([...ids]))).toEqual([...ids])
}

export async function openReviewFromInbox(page: Page, reviewId: string): Promise<void> {
  const row = page.locator(`#inbox-row-${reviewId}`)
  await row.click()
  expect(await rendered(page, async () => readSelectedId(page), matches(reviewId))).toBe(reviewId)
  await page.locator('section[aria-label="Előnézet"]').getByRole("button", { name: /Megnyitás/ }).click()
}

export async function waitForImages(page: Page, selector: string, count: number): Promise<void> {
  await expect(page.locator(selector)).toHaveCount(count)
  expect(await rendered(page, async () => page.locator(selector).evaluateAll(async (images) => {
    for (const image of images) {
      if (!(image instanceof HTMLImageElement)) return false
      await image.decode()
      if (!image.complete || image.naturalWidth === 0) return false
    }
    return images.length > 0
  }), matches(true))).toBe(true)
}

export async function imageHash(locator: Locator): Promise<string> {
  return locator.evaluate(async (element) => {
    if (!(element instanceof HTMLImageElement)) throw new Error("not an image")
    await element.decode()
    const response = await fetch(element.currentSrc)
    if (!response.ok) throw new Error(`image refused: ${String(response.status)}`)
    const bytes = await response.arrayBuffer()
    const digest = await crypto.subtle.digest("SHA-256", bytes)
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
  })
}

export async function expectFrameReady(page: Page, title: string): Promise<string> {
  const iframe = page.locator(`iframe[title="${title}"]`)
  await expect(iframe).toBeVisible()
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts allow-same-site-none-cookies")
  const body = page.frameLocator(`iframe[title="${title}"]`).locator("body")
  await expect(body).toBeVisible()
  const readyState = await body.evaluate((element) => {
    const doc = element.ownerDocument
    if (doc.readyState === "complete") return doc.readyState
    return new Promise<DocumentReadyState>((resolve) => {
      doc.defaultView?.addEventListener("load", () => { resolve(doc.readyState) }, { once: true })
    })
  })
  expect(readyState).toBe("complete")
  await expect(body).toHaveAttribute("data-action-ready", "true")
  expect(await body.getAttribute("data-action-ready")).toBe("true")
  return body.innerText()
}

export async function openBrowserPage(browser: Browser, conditions: DeskConditions): Promise<{ readonly context: BrowserContext; readonly page: Page }> {
  const context = await browser.newContext({
    viewport: { width: conditions.width, height: conditions.height },
    deviceScaleFactor: config.browser.deviceScaleFactor,
    colorScheme: conditions.colorScheme,
    ...regionalOptions,
  })
  await pinTheme(context)
  const page = await context.newPage()
  return { context, page }
}

export async function openReviewFromPalette(page: Page, title: string): Promise<void> {
  await page.keyboard.press("Control+k")
  const dialog = page.getByRole("dialog", { name: "Keresés" })
  await expect(dialog).toBeVisible()
  await dialog.getByPlaceholder("Keresés...").fill(title)
  await dialog.getByText(title, { exact: true }).click()
  await expectScreen(page, title)
}

export async function saveDecisionThroughPanel(
  page: Page,
  options: { readonly option?: string; readonly note: string; readonly button: string }
): Promise<SavedDecision> {
  if (options.option !== undefined) {
    await page.getByRole("radio", { name: new RegExp(options.option) }).click()
  }
  await page.getByLabel("Megjegyzés vagy kért változtatás").fill(options.note)
  const saved = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return response.request().method() === "POST" && /^\/api\/reviews\/[^/]+\/decisions$/u.test(url.pathname)
  })
  await page.getByRole("button", { name: options.button, exact: true }).click()
  const response = await saved
  const body = await response.text()
  expect(response.status(), body).toBe(200)
  return decodeSavedDecision(JSON.parse(body))
}

export async function saveCommentThroughPanel(page: Page, text: string): Promise<void> {
  await page.getByRole("tab", { name: /^Megjegyzések/u }).click()
  await page.getByLabel("Új megjegyzés az egész tételhez").fill(text)
  const saved = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return response.request().method() === "POST" && /^\/api\/reviews\/[^/]+\/comments$/u.test(url.pathname)
  })
  await page.getByRole("button", { name: "Küldés", exact: true }).click()
  expect((await saved).status()).toBe(200)
  await expect(page.getByLabel("Új megjegyzés az egész tételhez")).toHaveValue("")
  await expect(
    page.getByRole("tabpanel", { name: /^Megjegyzések/u }).getByText(text, { exact: true })
  ).toContainText(text)
}

export async function reconnectAfterOffline(page: Page, context: BrowserContext): Promise<void> {
  const disconnected = page.waitForEvent("requestfailed", {
    predicate: (request) => new URL(request.url()).pathname === eventsRoutes.stream,
  })
  await context.setOffline(true)
  await disconnected
  const stream = page.waitForResponse((response) =>
    new URL(response.url()).pathname === eventsRoutes.stream && response.status() === 200
  )
  await context.setOffline(false)
  await stream
  expect(await rendered(page, () => page.evaluate(() => navigator.onLine), matches(true))).toBe(true)
}

export async function captureSynchronized(
  first: Page,
  second: Page,
  name: string,
  viewport: { width: number; height: number },
  folder: string
): Promise<void> {
  for (const page of [first, second]) {
    expect(page.viewportSize()?.width, "Synchronized window width in CSS pixels").toBe(viewport.width)
    expect(await page.evaluate(() => window.devicePixelRatio), "Synchronized device pixel ratio").toBe(config.browser.deviceScaleFactor)
  }
  await mkdir(folder, { recursive: true })
  const captures = await Promise.all([first, second].map((page) =>
    page.screenshot({ animations: screenshotAnimations })
  ))
  const proof = await first.context().newPage()
  try {
    await proof.setViewportSize({ width: viewport.width, height: viewport.height * captures.length })
    await proof.setContent(`<body style="margin:0;background:#fff">${captures.map((buffer) =>
      `<img style="display:block;width:100%" alt="" src="data:image/png;base64,${buffer.toString("base64")}">`
    ).join("")}</body>`)
    await proof.screenshot({ path: join(folder, name) })
  } finally {
    await proof.close()
  }
}
