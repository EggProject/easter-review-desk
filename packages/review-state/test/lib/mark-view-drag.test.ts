import { config } from "@easter-review-desk/review-state/config"
import { expect, it } from "@effect/vitest"
import { draftAfterDrag, rectFromDrag } from "@easter-review-desk/review-state/lib/mark-view-drag"

const { minDrag } = config.marks

it("normalizes a drag in any direction and clamps it to the picture", () => {
  expect(rectFromDrag({ x: 2, y: 2 }, { x: -1, y: -1 })).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  expect(rectFromDrag({ x: 0.4, y: 0.5 }, { x: 0.1, y: 0.2 })).toEqual(minDrag > 0.3 + Number.EPSILON ? null : {
    x: 0.1,
    y: 0.2,
    w: 0.30000000000000004,
    h: 0.3,
  })
  expect(rectFromDrag({ x: -0.5, y: 0.1 }, { x: 0.5, y: 1.5 })).toEqual(minDrag > 0.5 + Number.EPSILON ? null : {
    x: 0,
    y: 0.1,
    w: 0.5,
    h: 0.9,
  })
})

it("drops a drag narrower or shorter than the minimum frame", () => {
  expect(rectFromDrag({ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.5 })).toBeNull()
  expect(rectFromDrag({ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 })).toBeNull()
  const start = Math.min(0.1, 1 - minDrag)
  const end = start + minDrag
  const minimum = rectFromDrag({ x: start, y: start }, { x: end, y: end })
  expect(minimum?.x).toBe(start)
  expect(minimum?.y).toBe(start)
  expect(minimum?.w).toBeCloseTo(minDrag, config.test.dragDecimals)
  expect(minimum?.h).toBeCloseTo(minDrag, config.test.dragDecimals)
  expect(rectFromDrag({ x: 0, y: 0 }, { x: Math.max(0, minDrag - 0.0001), y: 1 })).toBeNull()
})

it("keeps the typed note on a redraw and leaves the draft on a cancelled drag", () => {
  const draft = { x: 0.1, y: 0.1, w: 0.2, h: 0.2, note: "Marad" }
  expect(
    draftAfterDrag(draft, { x: 0.4, y: 0.5, w: 0.3, h: 0.25 })
  ).toEqual({ x: 0.4, y: 0.5, w: 0.3, h: 0.25, note: "Marad" })
  expect(draftAfterDrag(draft, null)).toBe(draft)
  expect(
    draftAfterDrag(null, { x: 0.4, y: 0.5, w: 0.3, h: 0.25 })
  ).toEqual({ x: 0.4, y: 0.5, w: 0.3, h: 0.25, note: "" })
})
