import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { TestClock } from "effect/testing"
import { readLifecycle, readWaiting } from "@easter-review-desk/review-operations/review-operations"
import { inFixtureStore, seedRound } from "./fixtures.ts"
import { webLifecycle } from "./http.ts"

it.effect("runs prerequisite and lifecycle migrations in order on a fresh disk store and reads exact handler records", () =>
  inFixtureStore(Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    expect(yield* sql`SELECT migration_id, name FROM effect_sql_migrations ORDER BY migration_id`).toStrictEqual([
      { migration_id: 1, name: "review" },
      { migration_id: 2, name: "lifecycle" },
    ])
    yield* migrate(migrations)
    expect(yield* sql`SELECT id FROM review_identity`).toStrictEqual([])
    expect(yield* readWaiting).toStrictEqual([])
    yield* TestClock.setTime(Date.UTC(2026, 0, 3))
    const reviewId = "review-migrated"
    yield* seedRound(reviewId)
    const post = yield* webLifecycle
    const text = "  Which button moved? "
    const note = "  Keep the current position. "
    const comment = yield* post(reviewId, "comments", { author: "user", text })
    expect(comment.status).toBe(200)
    const decision = yield* post(reviewId, "decisions", { outcome: "accepted", note })
    expect(decision.status).toBe(200)
    const at = "2026-01-03T00:00:00.000Z"
    expect(yield* readLifecycle(reviewId)).toStrictEqual({
      status: "decided",
      withdrawalReason: null,
      rounds: [{ n: 1, at: "2026-01-01T00:00:00.000Z", summary: "First submission", outcome: "accepted", note }],
      comments: [{ id: "c-review-migrated-1", author: "user", text, at }],
      decisions: [{
        id: "D-0001", reviewId, reviewTitle: "Button placement", issueKey: "buttons",
        sessionId: "review-session", outcome: "accepted", optionLabel: "", note, at,
      }],
    })
  }), migrations.slice(0, 2)))
