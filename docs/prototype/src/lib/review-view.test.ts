import { expect, it } from "vitest"
import { deskReducer } from "./desk-reducer"
import {
  initialScreenFromSearch,
  nextDecisionId,
  reviewShots,
  reviewThumbs,
  reviewWarnings,
} from "./review-view"
import type {
  DeskState,
  ImageReview,
  Shot,
  VariantsReview,
  BatchReview,
  TextReview,
  VideoReview,
} from "./types"
const shot = (id: string, width: number): Shot => ({
  id,
  width,
  measuredWidth: width,
  src: "",
  height: 1,
  capturedAt: "2026-01-01",
  commit: "a",
  stale: false,
})
const a = shot("a", 100)
const b = shot("b", 200)
const c = shot("c", 300)
const image: ImageReview = {
  id: "review",
  kind: "before-after",
  title: "title",
  question: "",
  page: "",
  issueKey: "issue",
  sessionId: "session",
  tags: [],
  status: "waiting-user",
  createdAt: "2026-01-01",
  rounds: [],
  options: [],
  markers: [],
  comments: [],
  sides: [
    { id: "b", label: "", shots: [c, a] },
    { id: "a", label: "", shots: [b, a] },
  ],
}
const state: DeskState = {
  reviews: [image],
  decisions: [],
  sessions: [],
  issues: [],
  screen: { name: "inbox" },
  now: "2026-01-01",
}
it("collects shots in display order for each review kind", () => {
  expect(reviewShots(image)).toEqual([a, b, a, c])
  const { sides: _sides, ...base } = image
  expect(_sides).toHaveLength(2)
  const variants: VariantsReview = {
    ...base,
    kind: "variants",
    current: c,
    options: [
      { id: "o", label: "", description: "", recommended: false, shot: b },
    ],
  }
  expect(reviewShots(variants)).toEqual([c, b])
  const batch: BatchReview = {
    ...base,
    kind: "batch",
    frames: [
      { id: "f", page: "", shot: b },
      { id: "g", page: "", shot: a },
    ],
  }
  expect(reviewShots(batch)).toEqual([b, a])
  const text: TextReview = {
    ...base,
    kind: "text",
    before: { label: "", text: "" },
    after: { label: "", text: "" },
  }
  const video: VideoReview = { ...base, kind: "video", src: "", duration: 0 }
  expect(reviewShots(text)).toEqual([])
  expect(reviewShots(video)).toEqual([])
})
it("selects widest side thumbnails and respects the limit", () => {
  expect(reviewThumbs(image, 2)).toEqual([b, c])
  expect(reviewThumbs(image, 1)).toEqual([b])
  expect(reviewThumbs(image, 0)).toEqual([])
  expect(reviewThumbs({ ...image, sides: [image.sides[1]] }, 1)).toEqual([a])
})
it("reports stale and mismatched shots", () => {
  expect(reviewWarnings(image)).toEqual({ stale: false, mismatch: false })
  const changed: ImageReview = {
    ...image,
    sides: [
      { id: "a", label: "", shots: [{ ...a, stale: true, measuredWidth: 9 }] },
    ],
  }
  expect(reviewWarnings(changed)).toEqual({ stale: true, mismatch: true })
})
it("predicts the reducer decision identifier", () => {
  const next = nextDecisionId(state)
  expect(next).toBe("D-0001")
  const updated = deskReducer(state, {
    type: "decide",
    reviewId: image.id,
    outcome: "accepted",
    note: "",
  })
  expect(updated.decisions[0].id).toBe(next)
  expect(nextDecisionId(updated)).toBe("D-0002")
})
it("selects the initial screen from the search string", () => {
  expect(initialScreenFromSearch("?review=review", state)).toEqual({
    name: "review",
    reviewId: "review",
  })
  expect(initialScreenFromSearch("?screen=decisions", state)).toEqual({
    name: "decisions",
  })
  expect(
    initialScreenFromSearch("?review=missing&screen=decisions", state)
  ).toEqual({ name: "inbox" })
  expect(initialScreenFromSearch("", state)).toEqual({ name: "inbox" })
})
