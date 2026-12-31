import { Clock, Effect, Exit } from "effect"
import type { TestClock } from "effect/testing"

export function advanceClock(
  request: Request,
  arrival: { wait(reviewId: string): Effect.Effect<unknown, unknown> },
  clock: TestClock.TestClock,
) {
  const url = new URL(request.url)
  if (request.method !== "POST" || url.pathname !== "/probe/advance-clock") return undefined
  const reviewId = url.searchParams.get("reviewId")
  const milliseconds = Number(url.searchParams.get("milliseconds"))
  if (!reviewId || !Number.isSafeInteger(milliseconds) || milliseconds <= 0) {
    return Effect.succeed(new Response(null, { status: 400 }))
  }
  return Effect.gen(function* () {
    const waiter = yield* arrival.wait(reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    yield* clock.adjust(milliseconds)
    const exit = waiter.pollUnsafe()
    if (exit === undefined) return new Response(null, { status: 202 })
    if (Exit.isFailure(exit)) return new Response(null, { status: 500 })
    return Response.json(exit.value)
  }).pipe(Effect.provideService(Clock.Clock, clock))
}
