import { Schema } from "effect"
import { contains, rendered, matches } from "@easter-review-desk/browser-harness/browser/rendered"
import { product, extension, suite, viewport, evidenceUrl } from "./config.ts"
import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { fileURLToPath } from "node:url"
import { expect } from "@playwright/test"
import { test, pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { startStaticServer } from "@easter-review-desk/browser-harness/browser/static-server"
import {
  composeEvidence,
  evidenceShots,
  readMarks,
  samplePicture,
  startFixturePage,
  dockedWidth,
  waitForDock,
  waitForMark,
} from "./harness.ts"
import { openPanel } from "./panel.ts"

const decodeCrop = Schema.decodeUnknownSync(Schema.Struct({ y: Schema.Number, height: Schema.Number }))
const decodeLayout = Schema.decodeUnknownSync(Schema.Struct({
  headerTop: Schema.Number,
  scrollTop: Schema.Number,
  scrollHeight: Schema.Number,
  clientHeight: Schema.Number,
  x: Schema.Number,
  y: Schema.Number,
}))

const fixtures = fileURLToPath(new URL(".", import.meta.url))


test.beforeAll(() => {
  const build = prebuiltExtension(product)
  expect(build.status, "extension build exit code").toBe(0)
})

function percent(value: string): number {
  return Number(value.replace("%", ""))
}

async function performMark(
  panel: Awaited<ReturnType<typeof openPanel>>["panel"],
  expected: number,
  action: () => Promise<void>,
): Promise<void> {
  await action()
  expect(await waitForMark(panel, expected)).toBe(true)
  expect(await readMarks(panel)).toHaveLength(expected)
}

async function dragArea(
  page: Awaited<ReturnType<typeof startFixturePage>>["page"],
  panel: Awaited<ReturnType<typeof openPanel>>["panel"],
  drag: { x: number; y: number; endX: number; endY: number },
  expected: number,
): Promise<void> {
  await performMark(panel, expected, async () => {
    await page.mouse.move(drag.x, drag.y)
    await page.mouse.down()
    await page.mouse.move(drag.endX, drag.endY, { steps: suite.dragSteps })
    await page.mouse.up()
  })
}

async function markElement(
  page: Awaited<ReturnType<typeof startFixturePage>>["page"],
  panel: Awaited<ReturnType<typeof openPanel>>["panel"],
  expected: number,
  whileWaiting?: () => Promise<void>,
) {
  const box = await page.locator("#cart-count").boundingBox()
  if (!box) throw new Error("the cart counter is missing")
  const view = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  await performMark(panel, expected, async () => {
    await page.locator("#cart-count").click()
    if (whileWaiting) await whileWaiting()
  })
  return {
    left: (box.x / view.width) * 100,
    top: (box.y / view.height) * 100,
    width: (box.width / view.width) * 100,
    height: (box.height / view.height) * 100,
  }
}

test("marks the counter by a click and an area by a drag before a note, and keeps the panel open", async () => {
  const server = await startStaticServer(fixtures)
  const loaded = await launchChromeWithExtension(extension, null, [
    `--window-size=${String(viewport.width)},${String(viewport.height)}`,
    `--force-device-scale-factor=${String(suite.scale)}`,
  ])
  try {
    await pinChrome(loaded)
    const { page, tabId } = await startFixturePage(loaded, server)
    const fullWidth = await page.evaluate(() => innerWidth)
    const opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    try {
      await page.bringToFront()
      expect(await rendered(opened.panel, () => opened.panel.evaluate("document.body.innerText"), contains(server.url))).toContain(server.url)
      const panelWidth = await dockedWidth(opened.panel)
      await waitForDock(page, fullWidth, panelWidth)
      expect(await page.evaluate(() => devicePixelRatio)).toBe(suite.scale)
      await opened.panel.clickText("Jelölés rajzolása")
      expect(await rendered(opened.panel, () => opened.panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\')?.textContent ?? ""'), matches("Jelölés rajzolása")))
        .toBe("Jelölés rajzolása")

      const plus = await page.locator("#cart-plus").boundingBox()
      if (!plus) throw new Error("the cart plus button is missing")
      const counter = await markElement(page, opened.panel, 1, async () => {
        expect(await readMarks(opened.panel)).toEqual([])
        await page.mouse.click(plus.x + plus.width / 2, plus.y + plus.height / 2)
      })
      expect(await page.locator("#cart-count").textContent()).toBe("128")
      const first = (await readMarks(opened.panel))[0]
      if (!first) throw new Error("the first mark is missing")
      expect(first).toMatchObject({ kind: "element", note: "", image: true })
      expect(percent(first.left)).toBeCloseTo(counter.left, suite.markDigits)
      expect(percent(first.top)).toBeCloseTo(counter.top, suite.markDigits)
      expect(percent(first.width)).toBeCloseTo(counter.width, suite.markDigits)
      expect(percent(first.height)).toBeCloseTo(counter.height, suite.markDigits)
      expect(await page.evaluate(() => document.body.dataset.cartClicks)).toBeUndefined()
      expect(await opened.panel.evaluate("document.body.innerText")).toContain("Review Desk")
      expect(await opened.panel.evaluate("document.body.innerText")).toContain("Megjegyzés")
      expect(await opened.panel.evaluate("document.body.innerText")).toContain("1. jelölés")
      expect(await opened.panel.evaluate("document.visibilityState")).toBe("visible")
      const firstShots = await evidenceShots(page, opened.panel)

      const row = await page.locator("#apple").boundingBox()
      if (!row) throw new Error("the apple row is missing")
      const view = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
      const drag = { x: row.x + 24, y: row.y + 12, endX: row.x + row.width - 24, endY: row.y + row.height - 12 }
      await dragArea(page, opened.panel, drag, 2)
      expect(await rendered(opened.panel, async () => (await readMarks(opened.panel)).length, matches(2))).toBe(2)

      const marks = await readMarks(opened.panel)
      const [element, area] = marks
      if (!element || !area) throw new Error("the two marks are missing")
      expect(area).toMatchObject({ kind: "area", note: "", image: true })
      expect(element.id).not.toBe(area.id)
      expect(element.naturalWidth).toBe(view.width)
      expect(element.naturalHeight).toBe(view.height)
      expect(area.naturalWidth).toBe(view.width)
      expect(area.naturalHeight).toBe(view.height)
      expect(area.left).not.toBe(element.left)
      expect(area.top).not.toBe(element.top)
      expect(percent(area.left)).toBeCloseTo((drag.x / view.width) * 100, suite.markDigits)
      expect(percent(area.top)).toBeCloseTo((drag.y / view.height) * 100, suite.markDigits)
      expect(percent(area.width)).toBeCloseTo(((drag.endX - drag.x) / view.width) * 100, suite.markDigits)
      expect(percent(area.height)).toBeCloseTo(((drag.endY - drag.y) / view.height) * 100, suite.markDigits)
      expect(await rendered(opened.panel, () =>
          opened.panel.evaluate(
            '[...document.querySelectorAll(\'[data-slot="mark"] img\')].every((image) => image.complete && image.naturalWidth > 0)',
          ), matches(true)))
        .toBe(true)
      const samples = await opened.panel.evaluate(`(async () => Promise.all([0, 1].map(async (index) => {
        const picture = document.querySelectorAll('[data-slot="mark"] img')[index]
        if (!picture) throw new Error("picture " + index + " is missing")
        await picture.decode()
        const canvas = document.createElement("canvas")
        canvas.width = picture.naturalWidth
        canvas.height = picture.naturalHeight
        const context = canvas.getContext("2d")
        if (!context) throw new Error("canvas is unavailable")
        context.drawImage(picture, 0, 0)
        const at = (x, y) => Array.from(context.getImageData(Math.round(x), Math.round(y), 1, 1).data).slice(0, 3)
        return { header: at(canvas.width / 2, 20), background: at(10, canvas.height - 10) }
      })))()`)
      expect(samples).toEqual([
        { header: [31, 61, 43], background: [244, 241, 232] },
        { header: [31, 61, 43], background: [244, 241, 232] },
      ])
      expect(await opened.panel.evaluate('document.querySelector(\'[data-slot="live-panel"]\')?.dataset.tabId')).toBe(
        String(tabId),
      )
      const secondShots = await evidenceShots(page, opened.panel)
      const areaCrop = decodeCrop(await opened.panel.evaluate(`(() => {
        const card = document.querySelectorAll('[data-slot="mark"]')[1]
        if (!card) throw new Error("the area preview is missing")
        const box = card.getBoundingClientRect()
        const top = Math.max(0, box.top - 8)
        const bottom = Math.min(innerHeight, box.bottom + 8)
        return { y: top, height: bottom - top }
      })()`))
      await composeEvidence(evidenceUrl, viewport, loaded.context, firstShots, suite.panelWidth, "live-page-element.png")
      const areaShot = await composeEvidence(evidenceUrl, viewport, loaded.context, secondShots, suite.panelWidth, "live-page-area.png", areaCrop)
      const marksShot = await composeEvidence(evidenceUrl, viewport, loaded.context, secondShots, suite.panelWidth, "side-panel-marks.png")
      expect(areaShot.equals(marksShot)).toBe(false)
      const border = await samplePicture(loaded.context, secondShots.page, [
        { x: drag.x + 10, y: drag.y + 1 },
        { x: drag.x + 10, y: drag.y + 10 },
        { x: drag.x + 10, y: row.y - 4 },
      ])
      expect(border).toEqual([
        [21, 93, 252],
        [255, 255, 255],
        [244, 241, 232],
      ])
    } finally {
      await opened.close()
    }
  } finally {
    await loaded.close()
    await server.close()
  }
})

test("scrolls the panel viewport while its header stays and the page keeps its native scroll", async () => {
  const server = await startStaticServer(fixtures)
  const loaded = await launchChromeWithExtension(extension, null, [
    `--window-size=${String(viewport.width)},${String(viewport.height)}`,
    `--force-device-scale-factor=${String(suite.scale)}`,
  ])
  try {
    await pinChrome(loaded)
    const { page, tabId } = await startFixturePage(loaded, server)
    const fullWidth = await page.evaluate(() => innerWidth)
    const opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    try {
      await page.bringToFront()
      expect(await rendered(opened.panel, () => opened.panel.evaluate("document.body.innerText"), contains(server.url))).toContain(server.url)
      const panelWidth = await dockedWidth(opened.panel)
      await waitForDock(page, fullWidth, panelWidth)
      expect(await page.evaluate(() => devicePixelRatio)).toBe(suite.scale)
      await opened.panel.clickText("Jelölés rajzolása")
      expect(await rendered(opened.panel, () => opened.panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\')?.textContent ?? ""'), matches("Jelölés rajzolása")))
        .toBe("Jelölés rajzolása")
      await markElement(page, opened.panel, 1)
      const row = await page.locator("#apple").boundingBox()
      if (!row) throw new Error("the apple row is missing")
      await dragArea(
        page,
        opened.panel,
        { x: row.x + 24, y: row.y + 12, endX: row.x + row.width - 24, endY: row.y + row.height - 12 },
        2,
      )
      expect(await rendered(opened.panel, async () => (await readMarks(opened.panel)).length, matches(2))).toBe(2)

      const layout = async () => decodeLayout(await opened.panel.evaluate(`(() => {
          const header = document.querySelector('[data-slot="panel-header"]')
          const viewport = document.querySelector('[data-slot="scroll-area-viewport"]')
          const box = viewport?.getBoundingClientRect()
          return {
            headerTop: header?.getBoundingClientRect().top ?? 0,
            scrollTop: viewport?.scrollTop ?? 0,
            scrollHeight: viewport?.scrollHeight ?? 0,
            clientHeight: viewport?.clientHeight ?? 0,
            x: box ? box.left + box.width / 2 : 0,
            y: box ? box.top + box.height / 2 : 0,
          }
        })()`))
      const before = await layout()
      expect(before.scrollHeight).toBeGreaterThan(before.clientHeight)
      await opened.panel.wheel(before.x, before.y, 400)
      expect(await rendered(opened.panel, async () => (await layout()).scrollTop, value => value > 0)).toBeGreaterThan(0)
      const after = await layout()
      expect(after.headerTop).toBeCloseTo(before.headerTop, suite.headerDigits)

      await page.mouse.move(500, 500)
      await page.mouse.wheel(0, 400)
      expect(await rendered(page, () => page.evaluate(() => window.scrollY), value => value > 0)).toBeGreaterThan(0)
      expect(
        await page.evaluate(
          () => (document.scrollingElement?.scrollHeight ?? 0) > window.innerHeight,
        ),
      ).toBe(true)
    } finally {
      await opened.close()
    }
  } finally {
    await loaded.close()
    await server.close()
  }
})

test("rejects duplicate marks and malformed panel data", async ({ page }) => {
  await page.setContent('<div data-slot="mark"></div><div data-slot="mark"></div>')
  const panel = { evaluate: (expression: string) => page.evaluate(expression) }
  expect(await waitForMark(panel, 1)).toBe(false)
  expect(await readMarks(panel)).toHaveLength(2)
  await expect(readMarks({ evaluate: () => Promise.resolve([{ id: false }]) })).rejects.toThrow()
})
