import { config } from "@easter-review-desk/review-state/config"
import { expect, it } from "vitest"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import {
  availableWidths,
  draftAfterDrag,
  formScrollShift,
  frameUncoverShift,
  markersFor,
  rectFromDrag,
  shotAt,
  startWidth,
  viewShowsMarks,
  type ImageReview,
} from "@easter-review-desk/review-state/lib/image-view"

const shot = (width: number): Shot => ({
  id: String(width),
  src: "",
  width,
  measuredWidth: width,
  height: 100,
  capturedAt: "2026-01-01",
  commit: "a",
})
const review: ImageReview = {
  id: "review",
  kind: "before-after",
  title: "",
  question: "",
  issueKey: "",
  sessionId: "",
  page: "",
  tags: [],
  status: "waiting-user",
  createdAt: "",
  rounds: [],
  options: [],
  markers: [],
  comments: [],
  sides: [
    { id: "a", label: "a", shots: [shot(800), shot(400)] },
    { id: "b", label: "b", shots: [shot(400), shot(600)] },
  ],
}
const marker = (n: number, width?: number): Marker => ({
  id: String(n),
  n,
  author: "agent",
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  note: "",
  ...(width === undefined ? {} : { width }),
})

it("collects unique widths in ascending order across sides", () => {
  expect(availableWidths(review)).toEqual([400, 600, 800])
})

it("starts at the lowest numbered marker with a width or the first available width", () => {
  expect(
    startWidth({
      ...review,
      markers: [marker(3, 800), marker(1), marker(2, 600)],
    })
  ).toBe(600)
  expect(startWidth({ ...review, markers: [marker(1)] })).toBe(400)
})

it("finds the shot at a width or returns undefined", () => {
  expect(shotAt(review.sides[0], 400)).toEqual(shot(400))
  expect(shotAt(review.sides[0], 600)).toBeUndefined()
})

it("filters markers by side and width and sorts by number", () => {
  const first = { ...marker(1, 400), sideId: "a" } as const
  const last = { ...marker(4, 400), sideId: "a", author: "user" } as const
  const items = [
    last,
    { ...marker(2, 400), sideId: "b" } as const,
    { ...marker(3, 800), sideId: "a" } as const,
    marker(5, 400),
    first,
  ]
  const markedReview: ImageReview = { ...review, markers: items }
  expect(markersFor(markedReview, "a", 400)).toEqual([first, last])
  expect(markersFor(markedReview, "b", 800)).toEqual([])
  expect(items[0]).toBe(last)
})

it("normalises and clamps a drag and rejects either dimension below the minimum", () => {
  const start = { x: 2, y: 0.75 }
  const end = { x: 0.25, y: -1 }
  const { minDrag } = config.marks
  const rect = minDrag > 0.75 + Number.EPSILON ? null : { x: 0.25, y: 0, w: 0.75, h: 0.75 }
  expect(rectFromDrag(start, end)).toEqual(rect)
  expect(rectFromDrag(end, start)).toEqual(rect)
  expect(rectFromDrag({ x: 0, y: 0 }, { x: minDrag, y: minDrag })).toEqual({
    x: 0,
    y: 0,
    w: minDrag,
    h: minDrag,
  })
  expect(rectFromDrag({ x: 1 - minDrag, y: 0 }, { x: 1, y: 1 })?.w).toBeCloseTo(minDrag, config.test.dragDecimals)
  expect(rectFromDrag({ x: 0, y: 0 }, { x: Math.max(0, minDrag / 2 - Number.EPSILON), y: 1 })).toBeNull()
  expect(rectFromDrag({ x: 0, y: -1 }, { x: 1, y: Math.max(0, minDrag / 2 - Number.EPSILON) })).toBeNull()
  expect(rectFromDrag(start, start)).toBeNull()
})

it("preserves a draft and its note across drags", () => {
  const rect = { x: 0, y: 0, w: 0.2, h: 0.2 }
  const next = { x: 0.1, y: 0.1, w: 0.3, h: 0.3 }
  const draft = { ...rect, note: "Note" }
  expect(draftAfterDrag(draft, null)).toBe(draft)
  expect(draftAfterDrag(draft, next)).toEqual({ ...next, note: "Note" })
  expect(draftAfterDrag(null, next)).toEqual({ ...next, note: "" })
  expect(draftAfterDrag(null, null)).toBeNull()
})

it("slides a frame the form would cover to just under the form", () => {
  expect(frameUncoverShift({ frameTop: 158, formBottom: 331 })).toBe(173 + config.marks.imageGapPx)
})

it("leaves a frame that already stands under the form where it is", () => {
  expect(frameUncoverShift({ frameTop: 331 + config.marks.imageGapPx, formBottom: 331 })).toBe(0)
  expect(frameUncoverShift({ frameTop: 389 + config.marks.imageGapPx, formBottom: 331 })).toBe(0)
})

it("scrolls by the room of the form while what stands above it is on screen", () => {
  expect(
    formScrollShift({ aboveBottom: 156, viewTop: 140, formTop: 172, belowTop: 378.5 })
  ).toBe(206.5)
})

it("leaves the scroll to the browser once what stands above the form is scrolled away", () => {
  expect(
    formScrollShift({ aboveBottom: -224, viewTop: 140, formTop: 140, belowTop: 346.5 })
  ).toBe(0)
  expect(
    formScrollShift({ aboveBottom: 140, viewTop: 140, formTop: 156, belowTop: 362.5 })
  ).toBe(0)
})

it("draws marks on the two views that show each picture on its own", () => {
  expect(viewShowsMarks("side")).toBe(true)
  expect(viewShowsMarks("stack")).toBe(true)
  expect(viewShowsMarks("slider")).toBe(false)
  expect(viewShowsMarks("fade")).toBe(false)
  expect(viewShowsMarks("difference")).toBe(false)
})
