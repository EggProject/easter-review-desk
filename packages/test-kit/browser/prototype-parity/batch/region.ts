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
  const log = await page.evaluateHandle(() => {
    const seen: { type: string; x: number; y: number }[] = []
    for (const type of ["pointerdown", "pointerup"]) {
      addEventListener(type, (event) => {
        if (event instanceof PointerEvent) seen.push({ type, x: event.clientX, y: event.clientY })
      }, true)
    }
    return seen
  })
  await page.mouse.move(bounds.left + bounds.width * start.x, bounds.top + bounds.height * start.y)
  await page.mouse.down()
  try {
    await page.mouse.move(bounds.left + bounds.width * end.x, bounds.top + bounds.height * end.y, { steps: parity.steps.batch })
  } finally {
    await page.mouse.up()
  }
  const seen = await log.jsonValue()
  const down = seen.filter(({ type }) => type === "pointerdown")
  const up = seen.filter(({ type }) => type === "pointerup")
  if (down.length !== 1 || up.length !== 1 || !down[0] || !up[0]) throw new Error("Expected one pointer press and release")
  return { bounds, down: { x: down[0].x, y: down[0].y }, up: { x: up[0].x, y: up[0].y } }
}
