import { BunRuntime } from "@effect/platform-bun"
import { Clock, Effect, Fiber } from "effect"
import { TestClock } from "effect/testing"
import { arrivalDeadlineMs, type Arrival } from "../../src/events/arrival.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { makeEventHttp } from "./http.ts"

type Outcome = Effect.Success<ReturnType<Arrival["Service"]["wait"]>>

BunRuntime.runMain(inBatchStore(() => Effect.gen(function* () {
  const scope = yield* Effect.scope
  const live = yield* Clock.Clock
  const testClock = yield* TestClock.make()
  let active: Clock.Clock = live
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => active.currentTimeMillisUnsafe(),
    get currentTimeMillis() { return active.currentTimeMillis },
    currentTimeNanosUnsafe: () => active.currentTimeNanosUnsafe(),
    get currentTimeNanos() { return active.currentTimeNanos },
    monotonicTimeNanosUnsafe: () => active.monotonicTimeNanosUnsafe(),
    get monotonicTimeNanos() { return active.monotonicTimeNanos },
    sleep: (duration) => active.sleep(duration),
  }
  const waiters = new Map<string, Fiber.Fiber<Outcome>>()
  const web = yield* makeEventHttp({
    beforeReviewEvent: Effect.fnUntraced(function* (reviewId: string, arrival: Arrival["Service"]) {
      // The waiter must be registered before publishing to a browser that can report immediately.
      const waiter = yield* arrival.wait(reviewId).pipe(Effect.forkIn(scope, { startImmediately: true }))
      waiters.set(reviewId, waiter)
    }),
    handle(request) {
      const url = new URL(request.url)
      if (request.method === "POST" && url.pathname === "/probe/use-test-clock") {
        active = testClock
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      if (request.method === "POST" && url.pathname === "/probe/advance-clock") {
        return Effect.runPromise(testClock.adjust(arrivalDeadlineMs + 1)).then(() => new Response(null, { status: 204 }))
      }
      if (request.method !== "GET" || url.pathname !== "/probe/arrival-outcome") return undefined
      const waiter = waiters.get(url.searchParams.get("reviewId") ?? "")
      if (waiter === undefined) return Promise.resolve(new Response(null, { status: 404 }))
      return Effect.runPromise(Fiber.join(waiter), { signal: request.signal }).then((outcome) => Response.json(outcome))
    },
  }).pipe(Effect.provideService(Clock.Clock, clock))

  yield* Effect.sync(() => { console.log(JSON.stringify({ url: web.url })) })
  return yield* Effect.never
})))
