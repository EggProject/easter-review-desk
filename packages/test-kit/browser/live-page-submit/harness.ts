import { Buffer } from "node:buffer"
import { expect, type BrowserContext, type CDPSession, type Page } from "@playwright/test"
import { Schema } from "effect"
import type { Panel } from "./panel.ts"
import { expectTheme } from "./theme.ts"
export { startFixturePage } from "../live-page-marks/harness.ts"

const panelMarks = Schema.Array(Schema.Struct({
  id: Schema.String,
  kind: Schema.String,
  note: Schema.String,
  image: Schema.Boolean,
  naturalWidth: Schema.Number,
  naturalHeight: Schema.Number,
  left: Schema.String,
  top: Schema.String,
  width: Schema.String,
  height: Schema.String,
  src: Schema.String,
}))
const decodeMarks = Schema.decodeUnknownSync(panelMarks)
const decodePoint = Schema.decodeUnknownSync(Schema.Struct({ x: Schema.Number, y: Schema.Number }))

export async function configureDesk(context: BrowserContext, extensionId: string, deskUrl: string): Promise<void> {
  const options = await context.newPage()
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`)
    await options.getByLabel("A Desk szerver címe").fill(deskUrl)
    await options.getByRole("button", { name: "Mentés" }).click()
    await options.goto("about:blank")
    await options.goto(`chrome-extension://${extensionId}/options.html`)
    await expect(options.getByLabel("A Desk szerver címe")).toHaveValue(deskUrl)
  } finally {
    await options.close()
  }
}

export async function readMarks(panel: Panel): Promise<typeof panelMarks.Type> {
  return decodeMarks(await panel.evaluate(`[...document.querySelectorAll('[data-slot="mark"]')].map((card) => {
    const picture = card.querySelector("img")
    const overlay = card.querySelector('[data-slot="mark-preview"] [aria-hidden="true"]')
    const note = card.querySelector("textarea")
    return {
      id: card.dataset.markId ?? "",
      kind: card.dataset.markKind ?? "",
      note: note?.value ?? "",
      image: (picture?.src ?? "").startsWith("data:image/png;base64,"),
      naturalWidth: picture?.naturalWidth ?? 0,
      naturalHeight: picture?.naturalHeight ?? 0,
      left: overlay?.style.left ?? "",
      top: overlay?.style.top ?? "",
      width: overlay?.style.width ?? "",
      height: overlay?.style.height ?? "",
      src: picture?.src ?? "",
    }
  })`))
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
  const panelWidth = (await panel.size()).width
  await panel.setMetrics(panelWidth, totalHeight, dpr)
  const pageSession = await page.context().newCDPSession(page)
  heldPageSessions.set(page, pageSession)
  await pageSession.send("Emulation.setDeviceMetricsOverride", {
    width: totalWidth - panelWidth,
    height: totalHeight,
    deviceScaleFactor: dpr,
    mobile: false,
  })
  await expect
    .poll(() => page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })))
    .toEqual({ width: totalWidth - panelWidth, height: totalHeight, dpr })
  await expect
    .poll(() => panel.evaluate("({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })"))
    .toEqual({ width: panelWidth, height: totalHeight, dpr })
}

async function markUntil(
  panel: Panel,
  expected: number,
  action: () => Promise<void>,
): Promise<void> {
  await expect
    .poll(
      async () => {
        if ((await readMarks(panel)).length >= expected) return true
        await action()
        return await expect
          .poll(async () => (await readMarks(panel)).length, { timeout: 600, intervals: [50] })
          .toBeGreaterThanOrEqual(expected)
          .then(
            () => true,
            () => false,
          )
      },
      { intervals: [200], timeout: 15000 },
    )
    .toBe(true)
}

export async function markElement(
  page: Page,
  panel: Panel,
  selector: string,
  expected: number,
): Promise<void> {
  await markUntil(panel, expected, async () => {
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
  await markUntil(panel, expected, async () => {
    await page.mouse.move(drag.x, drag.y)
    await page.mouse.down()
    await page.mouse.move(drag.endX, drag.endY, { steps: 8 })
    await page.mouse.up()
  })
}

export async function typeNote(panel: Panel, index: number, text: string): Promise<void> {
  await panel.typeInto(`[data-slot="mark"]:nth-of-type(${String(index + 1)}) textarea`, text)
  await expect.poll(async () => (await readMarks(panel))[index]?.note ?? "").toBe(text)
}

export async function expectEmptyDraft(panel: Panel, unsetLabel: string, submitLabel: string): Promise<void> {
  await expect.poll(() => panel.evaluate(`(() => ({
    previews: document.querySelectorAll('[data-slot="mark"] img').length,
    notes: document.querySelectorAll('[data-slot="mark"] textarea').length,
    targets: [...document.querySelectorAll('#session-select, #issue-select')].map((target) => target.textContent),
    disabled: [...document.querySelectorAll('button')].find((button) => button.textContent === ${JSON.stringify(submitLabel)})?.disabled,
  }))()`)).toEqual({ previews: 0, notes: 0, targets: [unsetLabel, unsetLabel], disabled: true })
}

export async function chooseTarget(panel: Panel, label: string, option: string): Promise<void> {
  const triggerId = label === "Munkamenet" ? "session-select" : "issue-select"
  const popup = '[data-slot="select-content"][data-open]'
  const options = `${popup} [role="option"]`
  await expectTheme(panel, `#${triggerId}`, { "border-top-color": "var(--input)", "border-radius": "var(--radius)" })
  await panel.clickSelector(`#${triggerId}`)
  const optionText = () => panel.evaluate(`[...document.querySelectorAll(${JSON.stringify(options)})].map((item) => item.textContent?.trim() ?? "")`)
  await expect.poll(optionText).toContain(option)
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
    "background-color": "var(--accent)", color: "var(--accent-foreground)", "border-radius": "calc(var(--radius) * 0.8)",
  })
  await panel.clickPoint(point.x, point.y)
  await expect.poll(() => panel.evaluate(`document.querySelector(${JSON.stringify(`#${triggerId}`)})?.textContent?.trim() ?? ""`))
    .toBe(option)
}
