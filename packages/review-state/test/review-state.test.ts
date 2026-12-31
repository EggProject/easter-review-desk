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

  it("keeps the selected decision when a snapshot refreshes the same review", () => {
    const screen = { name: "review", reviewId: "review", decisionId: "decision" } as const
    const initial = deskStateFromSnapshot(snapshot, screen, at)
    const refreshed = reduceDesk(initial, { kind: "snapshot", state: { ...snapshot, decisions: [event.decision] } })
    expect(refreshed.screen).toEqual(screen)
  })
})
