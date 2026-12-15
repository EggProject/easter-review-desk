import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { readBreadcrumbPage, readRowIds, readSelectedId } from "../inbox/read.ts"
import { decodeSavedDecision, type SavedDecision } from "./api.ts"

export const evidenceFolder = fileURLToPath(
  new URL("../../../../docs/evidence/issue-44/", import.meta.url)
)

export const INBOX_SECTION = 'section[aria-label="Várakozók"]'

export async function readScreen(page: Page): Promise<string> {
  return readBreadcrumbPage(page)
}

export async function expectScreen(page: Page, title: string): Promise<void> {
  await page.locator('header [data-slot="breadcrumb-page"]').waitFor({ state: "visible" })
  await expect.poll(async () => readScreen(page)).toBe(title)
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

export interface DecisionRow {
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
  await expect.poll(async () => (await readDecisionRows(page)).map(({ id }) => id)).toEqual([...ids])
  return readDecisionRows(page)
}

export async function clickMenuLabel(page: Page, label: string): Promise<void> {
  await page.locator('[data-sidebar="menu-button"]').filter({ hasText: label }).first().click()
}

export async function openDecisions(page: Page): Promise<void> {
  await clickMenuLabel(page, "Döntések")
  await expectScreen(page, "Döntések")
}

export async function readTextPaneText(page: Page, testId: string): Promise<string> {
  return page.getByTestId(testId).innerText()
}

export async function readIframeText(page: Page, title: string): Promise<string> {
  const frame = page.frameLocator(`iframe[title="${title}"]`)
  return frame.locator("body").innerText()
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

export async function capture(page: Page, name: string): Promise<void> {
  expect(page.viewportSize()?.width, "Screenshot width in CSS pixels").toBe(1400)
  expect(await page.evaluate(() => window.devicePixelRatio), "Screenshot device pixel ratio").toBe(2)
  await mkdir(evidenceFolder, { recursive: true })
  await page.addStyleTag({
    content: "* { transition-duration: 0s !important; animation-duration: 0s !important; }",
  })
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.screenshot({ path: join(evidenceFolder, name) })
}

export async function openDeskPage(page: Page, url: string): Promise<void> {
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto(url)
}

export async function waitForInboxRows(page: Page, ids: readonly string[]): Promise<void> {
  await expect.poll(async () => readRowIds(page)).toEqual([...ids])
}

export async function readSelected(page: Page): Promise<string | undefined> {
  return readSelectedId(page)
}

export async function openReviewFromInbox(page: Page, reviewId: string): Promise<void> {
  const row = page.locator(`#inbox-row-${reviewId}`)
  await row.click()
  await expect.poll(async () => readSelectedId(page)).toBe(reviewId)
  await page.locator('section[aria-label="Előnézet"]').getByRole("button", { name: /Megnyitás/ }).click()
}

export async function waitForImages(page: Page, selector: string, count: number): Promise<void> {
  await expect(page.locator(selector)).toHaveCount(count)
  await expect.poll(async () => page.locator(selector).evaluateAll(async (images) => {
    for (const image of images) {
      if (!(image instanceof HTMLImageElement)) return false
      await image.decode()
      if (!image.complete || image.naturalWidth === 0) return false
    }
    return images.length > 0
  })).toBe(true)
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
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts")
  const body = page.frameLocator(`iframe[title="${title}"]`).locator("body")
  await expect(body).toBeVisible()
  await expect.poll(() => body.evaluate((element) => element.ownerDocument.readyState)).toBe("complete")
  await expect.poll(() => body.evaluate((element) => element.getAttribute("data-action-ready"))).toBe("true")
  return body.innerText()
}

export async function openBrowserPage(browser: Browser): Promise<{ readonly context: BrowserContext; readonly page: Page }> {
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    locale: "hu-HU",
    timezoneId: "Europe/Budapest",
  })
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
    predicate: (request) => new URL(request.url()).pathname === "/api/events",
  })
  await context.setOffline(true)
  await disconnected
  const stream = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/events" && response.status() === 200
  )
  await context.setOffline(false)
  await stream
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true)
}

export async function captureSynchronized(first: Page, second: Page, name: string): Promise<void> {
  for (const page of [first, second]) {
    expect(page.viewportSize()?.width, "Synchronized window width in CSS pixels").toBe(1400)
    expect(await page.evaluate(() => window.devicePixelRatio), "Synchronized device pixel ratio").toBe(2)
  }
  await mkdir(evidenceFolder, { recursive: true })
  const captures = await Promise.all([first, second].map((page) =>
    page.screenshot({ animations: "disabled" })
  ))
  const proof = await first.context().newPage()
  try {
    await proof.setViewportSize({ width: 1400, height: 1800 })
    await proof.setContent(`<body style="margin:0;background:#fff">${captures.map((buffer) =>
      `<img style="display:block;width:100%" alt="" src="data:image/png;base64,${buffer.toString("base64")}">`
    ).join("")}</body>`)
    await proof.screenshot({ path: join(evidenceFolder, name) })
  } finally {
    await proof.close()
  }
}
