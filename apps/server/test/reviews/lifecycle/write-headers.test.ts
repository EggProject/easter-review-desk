import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { readLifecycle } from "@easter-review-desk/review-operations/review-operations"
import { inFixtureStore, seedRound } from "./fixtures.ts"
import { webLifecycle } from "./http.ts"

it.effect("refuses valid decision JSON with missing or text/plain Content-Type and preserves the disk store", () =>
  inFixtureStore(Effect.gen(function* () {
    const reviewId = "review-headers"
    yield* seedRound(reviewId)
    const sql = yield* SqlClient.SqlClient
    const before = yield* readLifecycle(reviewId)
    const post = yield* webLifecycle

    for (const contentType of [undefined, "text/plain"]) {
      const headers = new Headers()
      if (contentType !== undefined) headers.set("content-type", contentType)
      const label = `POST /api/reviews/${reviewId}/decisions with Content-Type ${contentType ?? "(missing)"}`
      const response = yield* post(reviewId, "decisions", { outcome: "accepted", note: "" }, headers)
      expect(response.status, label).toBe(415)
      expect(yield* sql`SELECT id FROM review_decision`, label).toHaveLength(0)
      expect(yield* readLifecycle(reviewId), label).toStrictEqual(before)
    }
  })))

it.effect("stores a decision with application/json and a charset parameter", () =>
  inFixtureStore(Effect.gen(function* () {
    const reviewId = "review-charset"
    yield* seedRound(reviewId)
    const post = yield* webLifecycle
    const response = yield* post(reviewId, "decisions", { outcome: "accepted", note: "" }, {
      "content-type": "application/json; charset=utf-8",
    })
    expect(response.status).toBe(200)
    expect(yield* readLifecycle(reviewId)).toMatchObject({ status: "decided", decisions: [{ outcome: "accepted" }] })
  })))
