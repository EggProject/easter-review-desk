import { describe, expect, it } from "@effect/vitest"
import {
  deskStateFromSnapshot, reduceDesk, type DeskEvent, type Snapshot,
} from "@easter-review-desk/review-state/review-state"

const at = "2026-12-11T12:00:00.000Z"
const first = { n: 1, at, summary: "Proposal" }
const second = { n: 2, at, summary: "Revision" }
const snapshot: Snapshot = {
  reviews: [{
    id: "review", sessionId: "session", issueKey: "DESK-1", page: "inbox", tags: [], createdAt: at,
    title: "Inbox", question: "Ready?", kind: "variants", status: "waiting-user",
    rounds: [first, second], options: [], markers: [], comments: [],
  }],
  sessions: [], issues: [], decisions: [], submissions: [],
}
const event: DeskEvent = {
  kind: "decision",
  decision: {
    id: "decision", reviewId: "review", sessionId: "session", issueKey: "DESK-1",
    reviewTitle: "Inbox", outcome: "accepted", optionLabel: "Ready", note: "Done", at,
  },
}
const note = { page: "inbox", width: 390, text: "Larger" }
const batch = { ok: 1, change: 1, notes: [note] }
const saved = { ...event.decision, batch }

describe("review state without a browser", () => {
  it("records the decision once and changes only the current round", () => {
    const initial = deskStateFromSnapshot(snapshot, { name: "review", reviewId: "review" }, at)
    const next = reduceDesk(initial, event)
    expect(next.reviews[0]).toMatchObject({
      decisionId: "decision", status: "decided",
      rounds: [first, { ...second, outcome: "accepted", note: "Done" }],
    })
    expect(next.decisions).toEqual([event.decision])
    expect(reduceDesk(next, event)).toBe(next)
    expect(initial.reviews[0]?.rounds).toEqual([first, second])
    expect(initial.decisions).toEqual([])
  })

  it("keeps the active screen and clock across a reconnect", () => {
    const initial = deskStateFromSnapshot(snapshot, { name: "decisions" }, at)
    const decided = reduceDesk(initial, event)
    const received = { ...snapshot, reviews: [] }
    expect(reduceDesk(decided, { kind: "snapshot", state: received })).toEqual({
      ...received, screen: { name: "decisions" }, now: at,
    })
  })

  it("keeps the decision list across equal snapshots while replacing the rest of the desk", () => {
    for (const decisions of [[], [saved]]) {
      const initial = deskStateFromSnapshot({ ...snapshot, decisions }, { name: "decisions" }, at)
      const received = {
        ...snapshot, decisions: structuredClone(decisions), reviews: [],
        sessions: [{ id: "session", folder: "shop" }], issues: [{ key: "DESK-1", title: "Shop" }],
      }
      const refreshed = reduceDesk(initial, { kind: "snapshot", state: received })
      expect(refreshed).toEqual({ ...received, screen: initial.screen, now: at })
      expect(refreshed.decisions).toBe(decisions)
      expect(deskStateFromSnapshot(received, initial.screen, at).decisions).toBe(received.decisions)
    }
  })

  it("applies additions, removals, reordered decisions and edits under the same ID", () => {
    const other = { ...event.decision, id: "other" }
    const initial = deskStateFromSnapshot({ ...snapshot, decisions: [saved, other] }, { name: "decisions" }, at)
    for (const decisions of [
      [saved, other, { ...other, id: "new" }],
      [saved],
      [other, saved],
      [{ ...saved, note: "Revised" }, other],
      [{ ...saved, batch: { ...batch, notes: [{ ...note, text: "Smaller" }] } }, other],
      [event.decision, other],
    ]) {
      expect(reduceDesk(initial, { kind: "snapshot", state: { ...snapshot, decisions } }).decisions).toBe(decisions)
    }
  })

  it("keeps the selected decision when a snapshot refreshes the same review", () => {
    const screen = { name: "review", reviewId: "review", decisionId: "decision" } as const
    const initial = deskStateFromSnapshot(snapshot, screen, at)
    const refreshed = reduceDesk(initial, { kind: "snapshot", state: { ...snapshot, decisions: [event.decision] } })
    expect(refreshed.screen).toEqual(screen)
  })
})
