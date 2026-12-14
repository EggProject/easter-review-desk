import { DeskSnapshot } from "@easter-review-desk-mcp/contract/http/events/events"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openQueryHttp } from "./http.ts"
import { at, decidedId, matchedDecision, matchPage, otherDecisions, pendingId, pendingNote, textItem } from "./sample.ts"
import { readJson, seedDesk } from "./seed.ts"

it.effect("emits the shared snapshot with every stored item from both sessions and all three decisions", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    const response = yield* request("/api/events")
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/event-stream")
    const body = yield* Effect.promise(() => response.text())
    const data = body.match(/^data: ?(.+)$/m)?.[1]
    if (data === undefined) throw new Error(`Missing event data: ${body}`)
    const { kind, state } = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
      kind: Schema.Literal("snapshot"), state: DeskSnapshot,
    })))(data)
    expect(kind).toBe("snapshot")
    expect(state.reviews.map(({ id, sessionId, status }) => ({ id, sessionId, status }))).toStrictEqual([
      { id: decidedId, sessionId: "session-two", status: "decided" },
      { id: "review-earlier", sessionId: "session-two", status: "waiting-agent" },
      { id: "review-other-issue", sessionId: "session-one", status: "decided" },
      { id: "review-other-pending", sessionId: "session-two", status: "waiting-user" },
      { id: pendingId, sessionId: "session-one", status: "waiting-user" },
    ])
    expect(state.decisions).toStrictEqual([otherDecisions[0], matchedDecision, otherDecisions[1]])
  })))

it.effect("lists only the calling session's items with their current states when no review ID is supplied", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    const first = yield* request("/api/sessions/session-one/reviews")
    expect(first.status, "session-one").toBe(200)
    expect(yield* readJson(first), "session-one").toStrictEqual({
      reviews: [{ id: "review-other-issue", status: "decided" }, { id: pendingId, status: "waiting-user" }],
    })
    const second = yield* request("/api/sessions/session-two/reviews")
    expect(second.status, "session-two").toBe(200)
    expect(yield* readJson(second), "session-two").toStrictEqual({
      reviews: [
        { id: decidedId, status: "decided" }, { id: "review-earlier", status: "waiting-agent" },
        { id: "review-other-pending", status: "waiting-user" },
      ],
    })
    const empty = yield* request("/api/sessions/session-empty/reviews")
    expect(empty.status, "session-empty").toBe(200)
    expect(yield* readJson(empty), "session-empty").toStrictEqual({ reviews: [] })
  })))

it.effect("reads the exact review-pending and review-decided states, original notes and option b by ID", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    const pending = yield* request(`/api/reviews/${pendingId}`)
    expect(pending.status, pendingId).toBe(200)
    expect(yield* readJson(pending), pendingId).toStrictEqual({
      ...textItem, id: pendingId, status: "waiting-user", createdAt: at,
      rounds: [{ n: 1, at, summary: "" }], options: [], markers: [],
      comments: [{ id: "c-review-pending-1", author: "user", text: pendingNote, at }],
    })
    const decided = yield* request(`/api/reviews/${decidedId}`)
    expect(decided.status, decidedId).toBe(200)
    expect(yield* readJson(decided), decidedId).toStrictEqual({
      ...textItem, id: decidedId, status: "decided", createdAt: at,
      page: matchPage, title: matchedDecision.reviewTitle, sessionId: matchedDecision.sessionId,
      rounds: [{ n: 1, at, summary: "", outcome: "accepted", note: "Mehet." }],
      options: [{ id: "b", label: "Kiemelés", description: "Move the button below the heading.", recommended: true }],
      markers: [], comments: [], decisionId: "decision-match", decision: matchedDecision,
    })
  })))

it.effect("names review-missing and its missing-review reason without any unrelated record", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    const missing = yield* request("/api/reviews/review-missing")
    expect(missing.status).toBe(404)
    expect(yield* readJson(missing)).toStrictEqual({
      _tag: "ReviewNotFound", reason: "missing-review", reviewId: "review-missing",
    })
  })))
