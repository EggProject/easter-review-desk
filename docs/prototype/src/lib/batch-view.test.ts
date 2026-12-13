import { describe, expect, it } from "vitest"
import { initialDeskState } from "./sample-data"
import {
  batchChrome,
  batchWidths,
  openFrames,
  decidedFrames,
  nextOpenFrameId,
  okQuestion,
  ownWork,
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
  it("lists the open pictures and the selected one, in review order", () => {
    const frames = [
      { ...review.frames[0], verdict: "ok" as const },
      { ...review.frames[1], verdict: "change" as const },
      { ...review.frames[2], verdict: undefined },
      { ...review.frames[3], verdict: undefined },
    ]
    expect(openFrames(frames, frames[1].id).map((frame) => frame.id)).toEqual([
      frames[1].id,
      frames[2].id,
      frames[3].id,
    ])
  })

  it("drops a decided picture from the open list once it is not selected", () => {
    const frames = [
      { ...review.frames[0], verdict: "ok" as const },
      { ...review.frames[1], verdict: undefined },
    ]
    expect(openFrames(frames, frames[1].id).map((frame) => frame.id)).toEqual([
      frames[1].id,
    ])
    expect(openFrames(frames)).toHaveLength(1)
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

it("batchChrome leaves the picture in the editor alone in full screen", () => {
  expect(batchChrome(false)).toEqual({ toolbar: true, list: true })
  expect(batchChrome(true)).toEqual({ toolbar: false, list: false })
})

it("ownWork counts the note and the person's own marks of one picture", () => {
  const [first, second] = review.frames
  const own = { x: 0, y: 0, w: 1, h: 1, n: 90, note: "jel" }
  const marked: BatchReview = {
    ...review,
    frames: [{ ...first, note: "szöveg" }, second, ...review.frames.slice(2)],
    markers: [
      ...review.markers,
      { ...own, id: "a", author: "user", frameId: first.id },
      { ...own, id: "b", author: "user", frameId: first.id },
      { ...own, id: "c", author: "agent", frameId: first.id },
      { ...own, id: "d", author: "user", frameId: second.id },
    ],
  }
  expect(ownWork(marked, first.id)).toEqual({ note: true, marks: 2 })
  expect(ownWork(marked, second.id)).toEqual({ note: false, marks: 1 })
  expect(ownWork(review, "missing")).toEqual({ note: false, marks: 0 })
})

it("okQuestion asks only when marking the picture as fine would delete something", () => {
  expect(okQuestion({ note: false, marks: 0 })).toBeUndefined()
  expect(okQuestion({ note: true, marks: 0 })).toBe(
    "Törlöd a kép megjegyzését?"
  )
  expect(okQuestion({ note: false, marks: 2 })).toBe(
    "Törlöd a kép 2 jelölését?"
  )
  expect(okQuestion({ note: true, marks: 1 })).toBe(
    "Törlöd a kép megjegyzését és 1 jelölését?"
  )
})
