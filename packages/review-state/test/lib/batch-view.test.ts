import { mediaRoutes } from "@easter-review-desk/http-contract/media/group"
import { describe, expect, it } from "vitest"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Frame } from "@easter-review-desk/domain-schemas/media"
import {
  batchChrome,
  batchProgress,
  batchWidths,
  decidedFrames,
  markersOfFrame,
  nextOpenFrameId,
  openFrames,
  selectedFrame,
  visibleFrames,
} from "@easter-review-desk/review-state/lib/batch-view"
import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"

function frame(id: string, width: number, verdict?: "ok" | "change"): Frame {
  const open: Frame = {
    id,
    page: `Oldal ${id}`,
    shot: {
      id: `shot-${id}`,
      src: mediaRoutes.read.replace(":key", encodeURIComponent(`${id}.svg`)),
      width,
      measuredWidth: width,
      height: 470,
      capturedAt: "2026-12-11T15:25:00.000Z",
      commit: "a1b2c3d",
    },
  }
  return verdict === undefined ? open : { ...open, verdict }
}

const narrow = frame("a", 390)
const wide = frame("b", 1440)

const review: BatchReview = {
  id: "r-admin-batch",
  title: "Admin oldalak",
  question: "Rendben vannak az admin oldalak?",
  issueKey: "SHOP-104",
  sessionId: "s-w22",
  page: "Admin oldalak",
  tags: ["admin"],
  status: "waiting-user",
  createdAt: "2026-12-11T15:30:00.000Z",
  rounds: [],
  options: [],
  markers: [],
  comments: [],
  kind: "batch",
  frames: [narrow, wide, frame("c", 390), frame("d", 1440)],
}

function marker(n: number, target: Partial<Marker>): Marker {
  return {
    id: String(n),
    n,
    author: "agent",
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    note: "",
    ...target,
  }
}

describe("batch view", () => {
  it("returns no decided pictures when none have a verdict", () => {
    expect(
      decidedFrames({
        ...review,
        frames: [frame("a", 390), frame("b", 1440), frame("c", 390)],
      })
    ).toEqual([])
  })

  it("returns only pictures with either verdict", () => {
    const ok = frame("a", 390, "ok")
    const open = frame("b", 1440)
    const change = frame("c", 390, "change")
    expect(decidedFrames({ ...review, frames: [ok, open, change] })).toEqual([
      ok,
      change,
    ])
  })

  it("keeps decided pictures in review order", () => {
    const change = frame("a", 390, "change")
    const open = frame("b", 1440)
    const ok = frame("c", 390, "ok")
    expect(decidedFrames({ ...review, frames: [change, open, ok] })).toEqual([
      change,
      ok,
    ])
  })

  it("lists the open pictures and the selected one, in review order", () => {
    const ok = frame("a", 390, "ok")
    const change = frame("b", 1440, "change")
    const openOne = frame("c", 390)
    const openTwo = frame("d", 1440)
    expect(
      openFrames([ok, change, openOne, openTwo], change.id).map(
        (item) => item.id
      )
    ).toEqual([change.id, openOne.id, openTwo.id])
  })

  it("drops a decided picture from the open list once it is not selected", () => {
    const ok = frame("a", 390, "ok")
    const open = frame("b", 1440)
    expect(openFrames([ok, open], open.id).map((item) => item.id)).toEqual([
      open.id,
    ])
    expect(openFrames([ok, open])).toHaveLength(1)
  })

  it("returns distinct widths in ascending order", () => {
    expect(batchWidths({ ...review, frames: [wide, narrow, wide] })).toEqual([
      390,
      1440,
    ])
  })

  it("filters frames by width while preserving order", () => {
    expect(visibleFrames(review, "all")).toEqual(review.frames)
    expect(visibleFrames(review, narrow.shot.width)).toEqual(
      review.frames.filter((item) => item.shot.width === narrow.shot.width)
    )
    expect(visibleFrames(review, -1)).toEqual([])
  })

  it("finds the next open frame and wraps without selecting the current frame", () => {
    const first = frame("a", 390)
    const second = frame("b", 1440)
    const third = frame("c", 390)
    expect(nextOpenFrameId([first, second, third], first.id)).toBe(second.id)
    expect(nextOpenFrameId([first, second, third], third.id)).toBe(first.id)
    expect(nextOpenFrameId([first], first.id)).toBeUndefined()
    expect(
      nextOpenFrameId(
        [frame("a", 390, "ok"), frame("b", 1440, "ok")],
        first.id
      )
    ).toBeUndefined()
  })

  it("keeps a visible selected frame even when it already has a verdict", () => {
    const open = frame("a", 390)
    const done = frame("b", 1440, "ok")
    expect(selectedFrame([open, done], done.id)).toBe(done)
  })

  it("selects the first open frame when the selection is missing or gone", () => {
    const done = frame("a", 390, "ok")
    const open = frame("b", 1440)
    expect(selectedFrame([done, open])).toBe(open)
    expect(selectedFrame([done, open], "missing")).toBe(open)
  })

  it("selects the first frame when all are closed and yields no selection for an empty list", () => {
    const first = frame("a", 390, "ok")
    const second = frame("b", 1440, "ok")
    expect(selectedFrame([first, second])).toBe(first)
    expect(selectedFrame([])).toBeUndefined()
  })
})

it("batchChrome leaves the picture in the editor alone in full screen", () => {
  expect(batchChrome(false)).toEqual({ toolbar: true, list: true })
  expect(batchChrome(true)).toEqual({ toolbar: false, list: false })
})

it("markersOfFrame returns only the picture's marks in ascending order", () => {
  const first = marker(1, { frameId: "a" })
  const last = marker(4, { frameId: "a" })
  const markers = [last, marker(2, { frameId: "b" }), marker(3, {}), first]
  expect(markersOfFrame({ ...review, markers }, "a")).toEqual([first, last])
  expect(markersOfFrame(review, "a")).toEqual([])
  expect(markers[0]).toBe(last)
})

it("batchProgress counts ok, change and open frames", () => {
  expect(
    batchProgress({
      ...review,
      frames: [frame("a", 390, "ok"), frame("b", 1440, "change"), frame("c", 390)],
    })
  ).toEqual({ total: 3, ok: 1, change: 1, open: 1 })
  expect(batchProgress({ ...review, frames: [narrow] })).toEqual({
    total: 1,
    ok: 0,
    change: 0,
    open: 1,
  })
})
