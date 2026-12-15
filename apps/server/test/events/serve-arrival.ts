import { BunRuntime } from "@effect/platform-bun"
import { Effect, Fiber } from "effect"
import type { Arrival } from "../../src/events/arrival.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { makeEventHttp } from "./http.ts"

type Outcome = Effect.Success<ReturnType<Arrival["Service"]["wait"]>>

BunRuntime.runMain(inBatchStore(() => Effect.gen(function* () {
  const scope = yield* Effect.scope
  const waiters = new Map<string, Fiber.Fiber<Outcome>>()
  const web = yield* makeEventHttp({
    beforeReviewEvent: Effect.fnUntraced(function* (reviewId: string, arrival: Arrival["Service"]) {
      // The waiter must be registered before publishing to a browser that can report immediately.
      const waiter = yield* arrival.wait(reviewId).pipe(Effect.forkIn(scope, { startImmediately: true }))
      waiters.set(reviewId, waiter)
    }),
    handle(request) {
      const url = new URL(request.url)
      if (request.method !== "GET" || url.pathname !== "/probe/arrival-outcome") return undefined
      const waiter = waiters.get(url.searchParams.get("reviewId") ?? "")
      if (waiter === undefined) return Promise.resolve(new Response(null, { status: 404 }))
      return Effect.runPromise(Fiber.join(waiter), { signal: request.signal }).then((outcome) => Response.json(outcome))
    },
  })
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: web.url })) })
  return yield* Effect.never
})))
