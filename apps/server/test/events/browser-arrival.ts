import { advanceClock } from "@easter-review-desk/test-fixtures/server/events/serve-arrival"
import { announce } from "@easter-review-desk/test-fixtures/server/serve"
import { runMain } from "../../src/runtime/run-main.ts"
import { Clock, Effect } from "effect"
import { TestClock } from "effect/testing"
import { inBatchStore } from "../reviews/batch/store.ts"
import { makeEventHttp, openEventHttp } from "./http.ts"

const openTimedHttp = Effect.gen(function* () {
  const clock = yield* TestClock.make()
  return yield* makeEventHttp((request, arrival) => advanceClock(request, arrival, clock))
    .pipe(Effect.provideService(Clock.Clock, clock))
})

runMain(inBatchStore(() => Effect.gen(function* () {
  const web = yield* (process.argv.includes("--test-clock") ? openTimedHttp : openEventHttp)
  return yield* announce({ url: web.url })
})))
