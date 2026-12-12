import { describe, expect, it } from "vitest"
import { markCapture, type CaptureState } from "./mark-capture"

type Draft = { paneId: string; picture?: string }
const empty: CaptureState<Draft> = { draft: null, active: null, queued: [] }
const first = { paneId: "first" }
const second = { paneId: "second" }
const request = {}
const other = {}
const start = (
  state: CaptureState<Draft>,
  draft = first,
  picking = true,
  hasElement = true
) =>
  markCapture(state, {
    type: "draft",
    draft,
    paneId: draft.paneId,
    picking,
    hasElement,
    request,
  })
const pending = () => start(empty).state
const queue = () => start(pending(), second).state
const sync = (paneId: string) => ({ type: "sync", paneId })

describe("mark capture lifecycle", () => {
  it("syncs a draft ignored when marking is off", () => {
    expect(start(empty, first, false)).toEqual({
      state: empty,
      effects: [sync("first")],
    })
  })
  it("syncs a draft whose frame has no element", () => {
    expect(start(empty, first, true, false)).toEqual({
      state: empty,
      effects: [sync("first")],
    })
  })
  it("queues an ignored draft while a capture is pending", () => {
    expect(start(pending(), second)).toEqual({
      state: {
        draft: first,
        active: { request, paneId: "first" },
        queued: ["second"],
      },
      effects: [],
    })
  })
  it("replaces a finished draft without clearing the note", () => {
    const finished = { ...empty, draft: { ...first, picture: "old" } }
    expect(start(finished, second)).toEqual({
      state: {
        draft: second,
        active: { request, paneId: "second" },
        queued: [],
      },
      effects: [{ type: "capture" }],
    })
  })
  it("finishes an active capture and syncs all waiting panes", () => {
    const draft = { ...first, picture: "picture" }
    expect(
      markCapture(queue(), {
        type: "answer",
        request,
        result: { ok: true, draft },
      })
    ).toEqual({
      state: { draft, active: null, queued: [] },
      effects: [sync("first"), sync("second")],
    })
  })
  it("drops a failed capture and note, reports it and syncs waiting panes", () => {
    expect(
      markCapture(queue(), {
        type: "answer",
        request,
        result: { ok: false, error: "timeout" },
      })
    ).toEqual({
      state: empty,
      effects: [
        sync("first"),
        sync("second"),
        { type: "clear-note" },
        { type: "toast", error: "timeout" },
      ],
    })
  })
  it("ignores late successes and failures while another request is active", () => {
    const state = queue()
    for (const result of [
      { ok: true as const, draft: first },
      { ok: false as const, error: "timeout" },
    ]) {
      expect(
        markCapture(state, { type: "answer", request: other, result })
      ).toEqual({ state, effects: [] })
    }
  })
  it("drops a pending capture and syncs all waiting panes", () => {
    expect(markCapture(queue(), { type: "drop" })).toEqual({
      state: empty,
      effects: [sync("first"), sync("second"), { type: "clear-note" }],
    })
  })
  it("syncs a finished draft when dropped", () => {
    expect(markCapture({ ...empty, draft: first }, { type: "drop" })).toEqual({
      state: empty,
      effects: [sync("first"), { type: "clear-note" }],
    })
  })
  it("invalidates a pending request on unmount without syncing", () => {
    const result = markCapture(queue(), { type: "unmount" })
    expect(result).toEqual({
      state: { draft: first, active: null, queued: [] },
      effects: [],
    })
    expect(
      markCapture(result.state, {
        type: "answer",
        request,
        result: { ok: false, error: "timeout" },
      })
    ).toEqual({ state: result.state, effects: [] })
  })
})
