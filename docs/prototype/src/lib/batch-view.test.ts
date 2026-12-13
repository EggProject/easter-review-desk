import { describe, expect, it } from "vitest"
import { initialDeskState } from "./sample-data"
import {
  batchWidths,
  frameChangeAction,
  decidedFrames,
  nextOpenFrameId,
  selectedFrame,
  visibleFrames,
} from "./batch-view"
import type { BatchReview } from "./types"

const review = initialDeskState().reviews.find(
  (item): item is BatchReview => item.kind === "batch"
)!

describe("batch view", () => {
  it("returns no decided pictures when none have a verdict", () => {
    const frames = review.frames.slice(0, 3).map((frame) => ({
      ...frame,
      verdict: undefined,
    }))
    expect(decidedFrames({ ...review, frames })).toEqual([])
  })

  it("returns only pictures with either verdict", () => {
    const frames = [
      { ...review.frames[0], verdict: "ok" as const },
      { ...review.frames[1], verdict: undefined },
      { ...review.frames[2], verdict: "change" as const },
    ]
    expect(decidedFrames({ ...review, frames })).toEqual([frames[0], frames[2]])
  })

  it("keeps decided pictures in review order", () => {
    const frames = [
      { ...review.frames[2], verdict: "change" as const },
      { ...review.frames[0], verdict: undefined },
      { ...review.frames[1], verdict: "ok" as const },
    ]
    expect(decidedFrames({ ...review, frames })).toEqual([frames[0], frames[2]])
  })
  it("saves a note without a frame as the note of the picture", () => {
    expect(
      frameChangeAction("r", "f", {
        note: " lelóg ",
        color: "blue",
        rect: null,
      })
    ).toEqual({
      type: "set-frame-verdict",
      reviewId: "r",
      frameId: "f",
      verdict: "change",
      note: " lelóg ",
    })
  })

  it("saves a note with a frame as a mark of that frame in the chosen colour", () => {
    const rect = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }
    expect(
      frameChangeAction("r", "f", { note: "itt", color: "green", rect })
    ).toEqual({
      type: "add-marker",
      reviewId: "r",
      marker: { ...rect, note: "itt", color: "green", frameId: "f" },
    })
  })

  it("saves nothing while the note is blank, with or without a frame", () => {
    const rect = { x: 0, y: 0, w: 1, h: 1 }
    expect(
      frameChangeAction("r", "f", { note: " ", color: "blue", rect: null })
    ).toBeNull()
    expect(
      frameChangeAction("r", "f", { note: "", color: "blue", rect })
    ).toBeNull()
  })

  it("returns distinct widths in ascending order", () => {
    const frames = [review.frames[1], review.frames[0], review.frames[1]]
    expect(batchWidths({ ...review, frames })).toEqual([390, 1440])
  })

  it("filters frames by width while preserving order", () => {
    const width = review.frames[0].shot.width
    expect(visibleFrames(review, "all")).toEqual(review.frames)
    expect(visibleFrames(review, width)).toEqual(
      review.frames.filter((frame) => frame.shot.width === width)
    )
    expect(visibleFrames(review, -1)).toEqual([])
  })

  it("finds the next open frame and wraps without selecting the current frame", () => {
    const frames = review.frames.slice(0, 3).map((frame) => ({
      ...frame,
      verdict: undefined,
    }))
    expect(nextOpenFrameId(frames, frames[0].id)).toBe(frames[1].id)
    expect(nextOpenFrameId(frames, frames[2].id)).toBe(frames[0].id)
    expect(nextOpenFrameId([frames[0]], frames[0].id)).toBeUndefined()
    expect(
      nextOpenFrameId(
        frames.map((frame) => ({ ...frame, verdict: "ok" })),
        frames[0].id
      )
    ).toBeUndefined()
  })

  it("keeps a visible selected frame even when it already has a verdict", () => {
    const open = { ...review.frames[0], verdict: undefined }
    const done = { ...review.frames[1], verdict: "ok" } as const
    expect(selectedFrame([open, done], done.id)).toBe(done)
  })

  it("selects the first open frame when the selection is missing or gone", () => {
    const done = { ...review.frames[0], verdict: "ok" } as const
    const open = { ...review.frames[1], verdict: undefined }
    expect(selectedFrame([done, open])).toBe(open)
    expect(selectedFrame([done, open], "missing")).toBe(open)
  })

  it("selects the first frame when all are closed and yields no selection for an empty list", () => {
    const first = { ...review.frames[0], verdict: "ok" } as const
    const second = { ...review.frames[1], verdict: "ok" } as const
    expect(selectedFrame([first, second])).toBe(first)
    expect(selectedFrame([])).toBeUndefined()
  })
})
