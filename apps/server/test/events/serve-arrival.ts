import { BunRuntime } from "@effect/platform-bun"
import { Clock, Effect, Exit } from "effect"
import { TestClock } from "effect/testing"
import { inBatchStore } from "../reviews/batch/store.ts"
import { makeEventHttp, openEventHttp } from "./http.ts"

const openTimedHttp = Effect.gen(function* () {
  const clock = yield* TestClock.make()
  return yield* makeEventHttp((request, arrival) => {
    const url = new URL(request.url)
    if (request.method !== "POST" || url.pathname !== "/probe/advance-clock") return undefined
    const reviewId = url.searchParams.get("reviewId")
    const milliseconds = Number(url.searchParams.get("milliseconds"))
    if (!reviewId || !Number.isSafeInteger(milliseconds) || milliseconds <= 0) {
      return Promise.resolve(new Response(null, { status: 400 }))
    }
    return Effect.runPromise(Effect.gen(function* () {
      const waiter = yield* arrival.wait(reviewId).pipe(Effect.forkChild({ startImmediately: true }))
      yield* clock.adjust(milliseconds)
      const exit = waiter.pollUnsafe()
      if (exit === undefined) return new Response(null, { status: 202 })
      if (Exit.isFailure(exit)) return new Response(null, { status: 500 })
      return Response.json(exit.value)
    }).pipe(Effect.provideService(Clock.Clock, clock)), { signal: request.signal })
  }).pipe(Effect.provideService(Clock.Clock, clock))
})

BunRuntime.runMain(inBatchStore(() => Effect.gen(function* () {
  const web = yield* (process.argv.includes("--test-clock") ? openTimedHttp : openEventHttp)
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: web.url })) })
  return yield* Effect.never
})))
