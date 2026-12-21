import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { parity } from "../config.ts"
import { expect, type Locator, type Page } from "@playwright/test"

export interface Point {
  readonly x: number
  readonly y: number
}

export interface Prescribed {
  readonly start: Point
  readonly end: Point
}

export interface Bounds {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface Region {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface Drawn {
  readonly bounds: Bounds
  readonly down: Point
  readonly up: Point
}

// Chrome keeps a pointer position as float32 (gfx::PointF) and a PointerEvent reports it as a double,
// so the client coordinate the product reads is the dispatched double rounded to float32.
// The stored region is the difference of the normalized endpoints and is not rounded again.
export function expectedRegion(bounds: Bounds, { start, end }: Prescribed) {
  const down = { x: Math.fround(bounds.left + bounds.width * start.x), y: Math.fround(bounds.top + bounds.height * start.y) }
  const up = { x: Math.fround(bounds.left + bounds.width * end.x), y: Math.fround(bounds.top + bounds.height * end.y) }
  const from = { x: (down.x - bounds.left) / bounds.width, y: (down.y - bounds.top) / bounds.height }
  const to = { x: (up.x - bounds.left) / bounds.width, y: (up.y - bounds.top) / bounds.height }
  return { down, up, region: { x: from.x, y: from.y, w: to.x - from.x, h: to.y - from.y } }
}

export function geometryMismatches(prescribed: Prescribed, drawn: Drawn, stored: Region) {
  const expected = expectedRegion(drawn.bounds, prescribed)
  const pairs: readonly (readonly [string, number, number])[] = [
    ["down.x", expected.down.x, drawn.down.x], ["down.y", expected.down.y, drawn.down.y],
    ["up.x", expected.up.x, drawn.up.x], ["up.y", expected.up.y, drawn.up.y],
    ["x", expected.region.x, stored.x], ["y", expected.region.y, stored.y],
    ["w", expected.region.w, stored.w], ["h", expected.region.h, stored.h],
  ]
  return pairs.filter(([, wanted, actual]) => !Object.is(wanted, actual)).map(([name]) => name)
}

export async function drawRegion(page: Page, picture: Locator, { start, end }: Prescribed): Promise<Drawn> {
  expect(await rendered(picture, () => picture.evaluate((img) => img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0), sameValue(true))).toBe(true)
  await picture.scrollIntoViewIfNeeded()
  const bounds = await picture.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return { left, top, width, height }
  })
  // Observe the drawing surface itself. Window-level events also include presses
  // on unrelated elements and releases after the page loses pointer capture.
  const surface = page.locator("[data-batch-detail] .cursor-crosshair")
  await expect(surface).toBeVisible()
  const gesture = await surface.evaluateHandle((element) => {
    const points: { type: string; x: number; y: number }[] = []
    const controller = new AbortController()
    for (const type of ["pointerdown", "gotpointercapture", "pointercancel", "lostpointercapture", "pointerup"]) {
      element.addEventListener(type, (event) => {
        if (event instanceof PointerEvent) points.push({ type, x: event.clientX, y: event.clientY })
      }, { signal: controller.signal })
    }
    return () => {
      controller.abort()
      return points
    }
  })
  await page.mouse.move(bounds.left + bounds.width * start.x, bounds.top + bounds.height * start.y)
  await page.mouse.down()
  try {
    await page.mouse.move(bounds.left + bounds.width * end.x, bounds.top + bounds.height * end.y, { steps: parity.steps.batch })
  } finally {
    await page.mouse.up()
  }
  const points = await gesture.evaluate((finish) => finish())
  await gesture.dispose()
  expect(points.map(({ type }) => type)).toEqual(["pointerdown", "gotpointercapture", "pointerup", "lostpointercapture"])
  const [press, , release] = points
  if (!press || !release) throw new Error("Missing drawing gesture")
  await expect(page.locator("[data-batch-detail] [data-mark-draft]")).toBeVisible()
  return { bounds, down: { x: press.x, y: press.y }, up: { x: release.x, y: release.y } }
}
