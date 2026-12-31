import { Effect } from "effect"
import { serve } from "../../serve.ts"

export function serveLifecycle<A, E, R, B, F, S>(
  seedRound: (id: string) => Effect.Effect<A, E, R>,
  seedWithdrawal: Effect.Effect<B, F, S>,
) {
  return Effect.gen(function* () {
    yield* seedRound("review-change")
    yield* seedRound("review-comment")
    yield* seedWithdrawal
    return yield* serve
  })
}
