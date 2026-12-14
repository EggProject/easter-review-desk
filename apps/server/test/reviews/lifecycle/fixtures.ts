import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { decide } from "../../../src/reviews/lifecycle/decide.ts"
import type { RoundFacts } from "../../../src/reviews/lifecycle/item.ts"
import { lifecycleMigration } from "../../../src/reviews/lifecycle/migrations/lifecycle.ts"
import { openRound } from "../../../src/reviews/lifecycle/open-round.ts"
import { migrate } from "../../../src/storage/migrator.ts"
import { reviewMigration } from "../../../src/storage/migrations/review.ts"
import { storeLayer } from "../../../src/storage/store.ts"

export const prepare = migrate([
  { id: 1, name: "review", run: reviewMigration },
  { id: 2, name: "lifecycle", run: lifecycleMigration },
])

export const withStore = <A, E, R>(folder: string, program: Effect.Effect<A, E, R>) =>
  program.pipe(Effect.provide(storeLayer(folder)), Effect.provide(BunFileSystem.layer))

export const inFixtureStore = <A, E, R>(program: Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    return yield* withStore(folder, prepare.pipe(Effect.andThen(program)))
  }))

export const sampleFacts: RoundFacts = {
  kind: "single",
  title: "Button placement",
  issueKey: "buttons",
  sessionId: "review-session",
  options: [],
}

export const choiceFacts: RoundFacts = {
  ...sampleFacts,
  kind: "variants",
  options: [{ id: "lower", label: "Lower button" }, { id: "upper", label: "Upper button" }],
}

export const seedRound = Effect.fnUntraced(function* (reviewId: string, n: 1 | 2 = 1, facts: RoundFacts = sampleFacts) {
  const sql = yield* SqlClient.SqlClient
  const at = `2026-01-0${String(n)}T00:00:00.000Z`
  const summary = n === 1 ? "First submission" : "Revised submission"
  yield* sql.withTransaction(Effect.gen(function* () {
    yield* sql`INSERT INTO review_identity (id) VALUES (${reviewId}) ON CONFLICT (id) DO NOTHING`
    yield* sql`INSERT INTO review_round (review_id, n, at, summary) VALUES (${reviewId}, ${n}, ${at}, ${summary})`
    yield* openRound(reviewId, facts)
  }))
})

export const seedWithdrawal = Effect.gen(function* () {
  yield* seedRound("review-withdraw")
  yield* decide("review-withdraw", { outcome: "accepted-with-changes", note: "Keep the original button spacing." })
  yield* seedRound("review-withdraw", 2)
})
