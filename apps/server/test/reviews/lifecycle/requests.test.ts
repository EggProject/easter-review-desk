import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readLifecycle, readWaiting } from "@easter-review-desk/review-operations/review-operations"
import { choiceFacts, inFixtureStore, sampleFacts, seedRound } from "./fixtures.ts"
import { webLifecycle } from "./http.ts"

it.effect("keeps stored state unchanged for invalid choices, notes, transitions and withdrawal reasons", () =>
  inFixtureStore(Effect.gen(function* () {
    yield* seedRound("variants", 1, choiceFacts)
    yield* seedRound("decided")
    yield* seedRound("batch", 1, { ...sampleFacts, kind: "batch" })
    const post = yield* webLifecycle
    expect((yield* post("decided", "decisions", { outcome: "accepted", note: "" })).status).toBe(200)
    const snapshot = Effect.all({
      variants: readLifecycle("variants"),
      decided: readLifecycle("decided"),
      batch: readLifecycle("batch"),
      waiting: readWaiting,
    })
    const before = yield* snapshot
    const requests = [
      { id: "variants", endpoint: "decisions", payload: { outcome: "accepted", note: "Looks good." }, reason: "option" },
      { id: "variants", endpoint: "decisions", payload: { outcome: "accepted-with-changes", note: " \n" }, reason: "note" },
      { id: "variants", endpoint: "decisions", payload: { outcome: "rejected", optionId: "unknown", note: "Try again." }, reason: "option" },
      { id: "variants", endpoint: "decisions", payload: { outcome: "accepted-with-changes", optionId: "upper", note: " \n" }, reason: "note" },
      { id: "variants", endpoint: "decisions", payload: { outcome: "rejected", note: "" }, reason: "note" },
      { id: "batch", endpoint: "decisions", payload: { outcome: "rejected", optionId: "unknown", note: "" }, reason: "kind" },
      { id: "decided", endpoint: "decisions", payload: { outcome: "rejected", note: " " }, reason: "note" },
      { id: "decided", endpoint: "decisions", payload: { outcome: "accepted", note: "" }, reason: "status" },
      { id: "decided", endpoint: "withdrawal", payload: { reason: "Replaced." }, reason: "status" },
      { id: "variants", endpoint: "withdrawal", payload: { reason: " \n" }, reason: "reason" },
    ] as const
    for (const { id, endpoint, payload, reason } of requests) {
      const context = `${endpoint} for ${id} with ${JSON.stringify(payload)}`
      const response = yield* post(id, endpoint, payload)
      expect(response.status, context).toBe(409)
      const body: unknown = yield* Effect.promise(() => response.json())
      expect(body, context).toStrictEqual({ _tag: "Refused", reason })
      expect(yield* snapshot, context).toStrictEqual(before)
    }

    for (const payload of [{}, { reason: "" }]) {
      const response = yield* post("variants", "withdrawal", payload)
      expect(response.status, JSON.stringify(payload)).toBe(400)
      expect(yield* snapshot, JSON.stringify(payload)).toStrictEqual(before)
    }

    const missing = [
      { endpoint: "decisions", payload: { outcome: "accepted", note: "" } },
      { endpoint: "comments", payload: { author: "agent", text: "" } },
      { endpoint: "withdrawal", payload: { reason: "Replaced." } },
    ] as const
    for (const { endpoint, payload } of missing) {
      expect((yield* post("missing", endpoint, payload)).status, endpoint).toBe(404)
      expect(yield* snapshot, endpoint).toStrictEqual(before)
    }
  })))

it.effect("stores blank agent comments in decided, waiting-agent and superseded history", () =>
  inFixtureStore(Effect.gen(function* () {
    yield* seedRound("decided")
    yield* seedRound("rejected")
    const post = yield* webLifecycle
    expect((yield* post("decided", "decisions", { outcome: "accepted", note: "" })).status).toBe(200)
    expect((yield* post("rejected", "decisions", { outcome: "rejected", note: "Try again." })).status).toBe(200)
    const checkComment = (reviewId: string, n: number, status: string) => Effect.gen(function* () {
      const before = yield* readLifecycle(reviewId)
      expect(before.status).toBe(status)
      const payload = { author: "agent", text: " \n" }
      const response = yield* post(reviewId, "comments", payload)
      expect(response.status, status).toBe(200)
      const saved: unknown = yield* Effect.promise(() => response.json())
      expect(saved).toMatchObject({ ...payload, id: `c-${reviewId}-${String(n)}` })
      expect(yield* readLifecycle(reviewId)).toStrictEqual({ ...before, comments: [...before.comments, saved] })
    })
    yield* checkComment("decided", 1, "decided")
    yield* checkComment("rejected", 1, "waiting-agent")
    const before = yield* readLifecycle("rejected")
    expect((yield* post("rejected", "withdrawal", { reason: "Replaced." })).status).toBe(200)
    expect(yield* readLifecycle("rejected")).toStrictEqual({ ...before, status: "superseded", withdrawalReason: "Replaced." })
    yield* checkComment("rejected", 2, "superseded")
  })))
