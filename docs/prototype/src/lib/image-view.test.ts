import { expect, it } from "vitest"
import { availableWidths, shotAt, startWidth } from "./image-view"
import type { ImageReview, Marker, Shot } from "./types"

const shot = (width: number): Shot => ({
  id: String(width),
  src: "",
  width,
  measuredWidth: width,
  height: 100,
  capturedAt: "2026-01-01",
  commit: "a",
  stale: false,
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
  width,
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
