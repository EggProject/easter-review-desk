import { expect, it } from "vitest"
import { draftAfterDrag, rectFromDrag } from "./mark-view-drag"

it("normalizes a drag in any direction and clamps it to the picture", () => {
  expect(rectFromDrag({ x: 0.4, y: 0.5 }, { x: 0.1, y: 0.2 })).toEqual({
    x: 0.1,
    y: 0.2,
    w: 0.30000000000000004,
    h: 0.3,
  })
  expect(rectFromDrag({ x: -0.5, y: 0.1 }, { x: 0.5, y: 1.5 })).toEqual({
    x: 0,
    y: 0.1,
    w: 0.5,
    h: 0.9,
  })
})

it("drops a drag narrower or shorter than the minimum frame", () => {
  expect(rectFromDrag({ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.5 })).toBeNull()
  expect(rectFromDrag({ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 })).toBeNull()
  const minimum = rectFromDrag({ x: 0.1, y: 0.1 }, { x: 0.12, y: 0.12 })
  expect(minimum?.x).toBe(0.1)
  expect(minimum?.y).toBe(0.1)
  expect(minimum?.w).toBeCloseTo(0.02, 12)
  expect(minimum?.h).toBeCloseTo(0.02, 12)
  expect(rectFromDrag({ x: 0.1, y: 0.1 }, { x: 0.1199, y: 0.5 })).toBeNull()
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
