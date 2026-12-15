import { BunRuntime } from "@effect/platform-bun"
import { Effect, Exit, Fiber, Layer } from "effect"
import { TestClock } from "effect/testing"
import type { Arrival } from "../../src/events/arrival.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { makeEventHttp } from "./http.ts"

type Outcome = Effect.Success<ReturnType<Arrival["Service"]["wait"]>>

BunRuntime.runMain(inBatchStore(() => Effect.gen(function* () {
  const scope = yield* Effect.scope
  const testClock = yield* Layer.build(TestClock.layer())
  let useTestClock = false
  const waiters = new Map<string, Fiber.Fiber<Outcome>>()
  const web = yield* makeEventHttp({
    beforeReviewEvent: Effect.fnUntraced(function* (reviewId: string, arrival: Arrival["Service"]) {
      // The waiter must be registered before publishing to a browser that can report immediately.
      const wait = arrival.wait(reviewId)
      const waiter = yield* (useTestClock ? Effect.provideContext(wait, testClock) : wait)
        .pipe(Effect.forkIn(scope, { startImmediately: true }))
      waiters.set(reviewId, waiter)
    }),
    handle(request) {
      const url = new URL(request.url)
      if (request.method === "POST" && url.pathname === "/probe/use-test-clock") {
        useTestClock = true
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      if (request.method === "POST" && url.pathname === "/probe/advance-clock") {
        const waiter = waiters.get(url.searchParams.get("reviewId") ?? "")
        const milliseconds = Number(url.searchParams.get("milliseconds"))
        if (waiter === undefined) return Promise.resolve(new Response(null, { status: 404 }))
        if (!Number.isSafeInteger(milliseconds) || milliseconds <= 0) {
          return Promise.resolve(new Response(null, { status: 400 }))
        }
        return Effect.runPromise(TestClock.adjust(milliseconds).pipe(Effect.provideContext(testClock))).then(() => {
          const exit = waiter.pollUnsafe()
          if (exit === undefined) return new Response(null, { status: 202 })
          return Exit.isSuccess(exit) ? Response.json(exit.value) : new Response(null, { status: 500 })
        })
      }
      if (request.method !== "GET" || url.pathname !== "/probe/arrival-outcome") return undefined
      const waiter = waiters.get(url.searchParams.get("reviewId") ?? "")
      if (waiter === undefined) return Promise.resolve(new Response(null, { status: 404 }))
      return Effect.runPromise(Fiber.join(waiter), { signal: request.signal }).then((outcome) => Response.json(outcome))
    },
  })

  yield* Effect.sync(() => { console.log(JSON.stringify({ url: web.url })) })
  return yield* Effect.never
})))
