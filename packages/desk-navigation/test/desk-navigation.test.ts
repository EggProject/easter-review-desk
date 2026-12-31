import { describe, expect, it } from "@effect/vitest"
import type { Review } from "@easter-review-desk/domain-schemas/review"
import type { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import { archivedReview, initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"

const at = "2026-12-10T12:00:00.000Z"
const review: Review = {
  id: "design + 7", sessionId: "session", issueKey: "DESK-7", page: "cart", tags: [], createdAt: at,
  title: "Cart", question: "Second question", kind: "video", src: "/api/media/second",
  status: "waiting-user", options: [], markers: [], comments: [],
  rounds: [{ n: 1, at, summary: "First" }, { n: 2, at, summary: "Second" }],
}
const detail: typeof DecisionDetail.Type = {
  decision: {
    id: "d1", reviewId: review.id, reviewTitle: review.title, issueKey: review.issueKey,
    sessionId: review.sessionId, outcome: "accepted", optionLabel: "Ready", note: "Done", at: "2026-12-10T12:15:00.000Z",
  },
  round: { n: 1, question: "First question", kind: "video", src: "/api/media/first", options: [], markers: [] },
}

describe("desk navigation without a browser", () => {
  it("uses the first decoded review id and resolves it against the current snapshot", () => {
    const current = { reviews: [review] }
    expect(initialScreenFromSearch("?review=design+%2B+7&review=other&screen=decisions", current))
      .toEqual({ name: "review", reviewId: review.id })
    expect(initialScreenFromSearch("?review=missing", { reviews: [] })).toEqual({ name: "inbox" })
    expect(initialScreenFromSearch("?review=&screen=submissions", current)).toEqual({ name: "inbox" })
    expect(initialScreenFromSearch("?screen=decisions", current)).toEqual({ name: "decisions" })
    expect(initialScreenFromSearch("?screen=submissions", current)).toEqual({ name: "submissions" })
    expect(initialScreenFromSearch("?screen=other", current)).toEqual({ name: "inbox" })
  })

  it("opens exactly the selected decision without overwriting the current round", () => {
    const archived = archivedReview(review, detail)
    expect(archived).toEqual({
      ...review,
      decisionId: "d1", status: "decided", rounds: [review.rounds[0]],
      question: "First question", src: "/api/media/first",
    })
    expect(review.rounds.map(round => round.n)).toEqual([1, 2])
    expect(review.src).toBe("/api/media/second")
  })

  it("uses the saved labels and the original submission time after a revision", () => {
    const later = "2026-12-11T12:00:00.000Z"
    const revised = {
      ...review,
      title: "Revised cart", issueKey: "DESK-8", sessionId: "next", createdAt: later,
      page: "checkout", tags: ["checkout"],
      comments: [{ id: "c1", author: "user" as const, text: "For both rounds", at: later }],
      rounds: [{ n: 1, at, summary: "First" }, { n: 2, at: later, summary: "Second" }],
    }
    expect(archivedReview(revised, detail)).toMatchObject({
      title: review.title, issueKey: review.issueKey, sessionId: review.sessionId, createdAt: at,
      page: revised.page, tags: revised.tags, comments: revised.comments,
    })
    expect(revised).toMatchObject({
      title: "Revised cart", issueKey: "DESK-8", sessionId: "next", createdAt: later,
    })
  })

  it("cannot attach a different review's decision to this review", () => {
    expect(archivedReview(review, {
      ...detail, decision: { ...detail.decision, reviewId: "other" },
    })).toBeUndefined()
  })

  it("cannot substitute the last known round for a missing round", () => {
    expect(archivedReview({ ...review, rounds: review.rounds.slice(1) }, detail)).toBeUndefined()
    expect(archivedReview(review, { ...detail, round: { ...detail.round, n: 3 } })).toBeUndefined()
  })
})
