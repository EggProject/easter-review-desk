import type { ArrivalResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import { Context, Deferred, Effect, Layer } from "effect"

type Outcome = typeof ArrivalResult.Type

export const arrivalDeadlineMs = 2_000

export class Arrival extends Context.Service<Arrival, {
  readonly wait: (reviewId: string) => Effect.Effect<Outcome>
  readonly report: (outcome: Outcome) => Effect.Effect<void>
}>()("server/events/Arrival") {
  static readonly layer = Layer.sync(Arrival, () => {
    const pending = new Map<string, Set<Deferred.Deferred<Outcome>>>()

    return Arrival.of({
      wait: (reviewId) => Effect.acquireUseRelease(
        Deferred.make<Outcome>().pipe(Effect.tap((waiter) => Effect.sync(() => {
          const waiters = pending.get(reviewId) ?? new Set()
          waiters.add(waiter)
          pending.set(reviewId, waiters)
        }))),
        (waiter) => Deferred.await(waiter).pipe(Effect.timeoutOrElse({
          duration: arrivalDeadlineMs,
          orElse: () => Effect.succeed<Outcome>({
            reviewId, notified: false, reason: "Notifications are unavailable.",
          }),
        })),
        (waiter) => Effect.sync(() => {
          const waiters = pending.get(reviewId)
          waiters?.delete(waiter)
          if (waiters?.size === 0) pending.delete(reviewId)
        }),
      ),
      report: (outcome) => Effect.suspend(() => Effect.forEach(
        pending.get(outcome.reviewId) ?? [],
        (waiter) => Deferred.succeed(waiter, outcome),
        { discard: true },
      )),
    })
  })
}
