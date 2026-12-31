import { contains, matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { suite } from "../live-page-marks/config.ts"
import { Buffer } from "node:buffer"
import { expect, type BrowserContext, type CDPSession, type Page } from "@playwright/test"
import { Schema } from "effect"
import type { Panel } from "./panel.ts"
import { expectTheme } from "./theme.ts"
import { dockedWidth, readMarks, waitForMark } from "../live-page-marks/harness.ts"
export { readMarks, startFixturePage } from "../live-page-marks/harness.ts"

const decodePoint = Schema.decodeUnknownSync(Schema.Struct({ x: Schema.Number, y: Schema.Number }))

export async function configureDesk(context: BrowserContext, extensionId: string, deskUrl: string, key = ""): Promise<void> {
  const options = await context.newPage()
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`)
    await options.getByLabel("A Desk szerver címe").fill(deskUrl)
    await options.getByLabel("API-kulcs").fill(key)
    await options.getByRole("button", { name: "Mentés" }).click()
    await expect(options.getByRole("status")).toHaveText("Elmentve")
    await options.goto("about:blank")
    await options.goto(`chrome-extension://${extensionId}/options.html`)
    await expect(options.getByLabel("A Desk szerver címe")).toHaveValue(deskUrl)
    await expect(options.getByLabel("API-kulcs")).toHaveValue(key)
  } finally {
    await options.close()
  }
}

const heldPageSessions = new WeakMap<Page, CDPSession>()

export async function captureEmulatedPage(page: Page): Promise<Buffer> {
  const session = heldPageSessions.get(page)
  if (!session) throw new Error("the page has no emulated viewport")
  heldPageSessions.delete(page)
  try {
    const view = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    const shot = await session.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: view.width, height: view.height, scale: 1 },
    })
    return Buffer.from(shot.data, "base64")
  } finally {
    await session.detach()
  }
}

export async function prepareMarkingWindow(
  page: Page,
  panel: Panel,
  totalWidth: number,
  totalHeight: number,
  dpr: number,
): Promise<void> {
  const panelWidth = await dockedWidth(panel)
  await panel.setMetrics(panelWidth, totalHeight, dpr)
  const pageSession = await page.context().newCDPSession(page)
  heldPageSessions.set(page, pageSession)
  await pageSession.send("Emulation.setDeviceMetricsOverride", {
    width: totalWidth - panelWidth,
    height: totalHeight,
    deviceScaleFactor: dpr,
    mobile: false,
  })
  expect(await rendered(page, () => page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })), matches({ width: totalWidth - panelWidth, height: totalHeight, dpr })))
    .toEqual({ width: totalWidth - panelWidth, height: totalHeight, dpr })
  expect(await rendered(panel, () => panel.evaluate("({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })"), matches({ width: panelWidth, height: totalHeight, dpr })))
    .toEqual({ width: panelWidth, height: totalHeight, dpr })
}

async function performMark(panel: Panel, expected: number, draw: () => Promise<void>): Promise<void> {
  // The panel confirms picking only after the content script has installed its input handler.
  const mode = () => panel.evaluate(`document.querySelector('button[aria-pressed="true"]')?.textContent`)
  expect(await rendered(panel, mode, matches("Jelölés rajzolása"))).toBe("Jelölés rajzolása")
  await draw()
  expect(await waitForMark(panel, expected)).toBe(true)
  expect(await readMarks(panel)).toHaveLength(expected)
}

export async function markElement(
  page: Page,
  panel: Panel,
  selector: string,
  expected: number,
): Promise<void> {
  await performMark(panel, expected, async () => {
    await page.locator(selector).click()
  })
}

export async function dragArea(
  page: Page,
  panel: Panel,
  selector: string,
  expected: number,
): Promise<void> {
  const row = await page.locator(selector).boundingBox()
  if (!row) throw new Error(`the ${selector} drag target is missing`)
  const drag = {
    x: row.x + 24,
    y: row.y + 12,
    endX: row.x + row.width - 24,
    endY: row.y + row.height - 12,
  }
  await performMark(panel, expected, async () => {
    await page.mouse.move(drag.x, drag.y)
    await page.mouse.down()
    await page.mouse.move(drag.endX, drag.endY, { steps: suite.dragSteps })
    await page.mouse.up()
  })
}

export async function typeNote(panel: Panel, index: number, text: string): Promise<void> {
  await panel.typeInto(`[data-slot="mark"]:nth-of-type(${String(index + 1)}) textarea`, text)
  expect(await rendered(panel, async () => (await readMarks(panel))[index]?.note ?? "", matches(text))).toBe(text)
}

export async function expectEmptyDraft(panel: Panel, unsetLabel: string, submitLabel: string): Promise<void> {
  expect(await rendered(panel, () => panel.evaluate(`(() => ({
    previews: document.querySelectorAll('[data-slot="mark"] img').length,
    notes: document.querySelectorAll('[data-slot="mark"] textarea').length,
    targets: [...document.querySelectorAll('#session-select, #issue-select')].map((target) => target.textContent),
    disabled: [...document.querySelectorAll('button')].find((button) => button.textContent === ${JSON.stringify(submitLabel)})?.disabled,
  }))()`), matches({ previews: 0, notes: 0, targets: [unsetLabel, unsetLabel], disabled: true }))).toEqual({ previews: 0, notes: 0, targets: [unsetLabel, unsetLabel], disabled: true })
}

export async function chooseTarget(panel: Panel, label: string, option: string): Promise<void> {
  const triggerId = label === "Munkamenet" ? "session-select" : "issue-select"
  const popup = '[data-slot="select-content"][data-open]'
  const options = `${popup} [role="option"]`
  await expectTheme(panel, `#${triggerId}`, { "border-top-color": "var(--input)", "border-radius": "var(--radius)" })
  await panel.clickSelector(`#${triggerId}`)
  const optionText = () => panel.evaluate(`[...document.querySelectorAll(${JSON.stringify(options)})].map((item) => item.textContent?.trim() ?? "")`)
  expect(await rendered(panel, optionText, contains(option))).toContain(option)
  await expectTheme(panel, popup, {
    "background-color": "var(--popover)", color: "var(--popover-foreground)", "border-radius": "var(--radius)",
  })
  const point = decodePoint(await panel.evaluate(`(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const target = [...document.querySelectorAll(${JSON.stringify(options)})].find((item) => item.textContent?.trim() === ${JSON.stringify(option)})
    if (!(target instanceof HTMLElement)) throw new Error("option not found")
    const box = target.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })()`))
  await panel.movePoint(point.x, point.y)
  await expectTheme(panel, `${options}:focus`, {
    "background-color": "var(--accent)", color: "var(--accent-foreground)", "border-radius": "var(--corner-md)",
  })
  await panel.clickPoint(point.x, point.y)
  expect(await rendered(panel, () => panel.evaluate(`document.querySelector(${JSON.stringify(`#${triggerId}`)})?.textContent?.trim() ?? ""`), matches(option)))
    .toBe(option)
}
