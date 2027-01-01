import { runMain } from "../../../src/runtime/run-main.ts"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Effect, Schema } from "effect"
import { prepare, seedRound, withStore } from "./fixtures.ts"
import { webLifecycle } from "./http.ts"

runMain(Effect.scoped(Effect.gen(function* () {
  const [folder, reviewId, note, ...initialReviews] = Schema.decodeUnknownSync(
    Schema.TupleWithRest(Schema.Tuple([Schema.NonEmptyString, Schema.NonEmptyString, Schema.String]), [Schema.NonEmptyString]),
  )(process.argv.slice(2))
  const decision = yield* withStore(folder, Effect.gen(function* () {
    yield* prepare
    for (const initialReview of initialReviews) yield* seedRound(initialReview)
    const post = yield* webLifecycle
    const response = yield* post(reviewId, "decisions", { outcome: "accepted", note })
    if (!response.ok) return yield* Effect.die(new Error(`Decision for ${reviewId} failed with HTTP ${String(response.status)}`))
    const body: unknown = yield* Effect.promise(() => response.json())
    return Schema.decodeUnknownSync(Decision)(body)
  }))
  yield* Effect.sync(() => {
    console.log(JSON.stringify(decision))
  })
})))
