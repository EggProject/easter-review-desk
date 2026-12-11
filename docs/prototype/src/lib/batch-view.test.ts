import { describe, expect, it } from "vitest"
import { initialDeskState } from "./sample-data"
import { batchWidths, nextOpenFrameId, visibleFrames } from "./batch-view"
import type { BatchReview } from "./types"

const review = initialDeskState().reviews.find(
  (item): item is BatchReview => item.kind === "batch"
)!

describe("batch view", () => {
  it("returns distinct widths in ascending order", () => {
    const frames = [review.frames[0], review.frames[1], review.frames[0]]
    const widths = [...new Set(frames.map((frame) => frame.shot.width))].sort(
      (a, b) => a - b
    )
    expect(batchWidths({ ...review, frames })).toEqual(widths)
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
})
