import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { BunRuntime } from "@effect/platform-bun"
import { Effect, Schema } from "effect"
import { prepare, withStore } from "./fixtures.ts"
import { webLifecycle } from "./http.ts"

BunRuntime.runMain(Effect.scoped(Effect.gen(function* () {
  const [folder, reviewId, note] = Schema.decodeUnknownSync(
    Schema.Tuple([Schema.NonEmptyString, Schema.NonEmptyString, Schema.String]),
  )(process.argv.slice(2))
  const decision = yield* withStore(folder, Effect.gen(function* () {
    yield* prepare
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
