import type { ArrivalOutcome } from "@easter-review-desk-mcp/contract/http/events/arrival"
import type { ArrivalResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import { Clock, Context, Deferred, Effect, Layer } from "effect"

export const arrivalDeadlineMs = 2_000

export const disconnectedArrival = (reviewId: string): ArrivalOutcome => ({
  reviewId, notified: false, status: "disconnected", reason: "No browser reported the notification outcome.",
})

const browserOutcome = (report: typeof ArrivalResult.Type): ArrivalOutcome => {
  if (report.notified) return { ...report, status: "granted" }
  switch (report.reason) {
    case "Permission was denied.": return { ...report, status: "denied" }
    case "Permission was not requested.": return { ...report, status: "not-requested" }
    case "Notifications are unavailable.": return { ...report, status: "insecure-or-unsupported" }
    default: return { ...report, status: "unavailable" }
  }
}

export class Arrival extends Context.Service<Arrival, {
  readonly start: (reviewId: string) => Effect.Effect<void>
  readonly wait: (reviewId: string) => Effect.Effect<ArrivalOutcome | undefined>
  readonly report: (outcome: typeof ArrivalResult.Type) => Effect.Effect<void>
}>()("server/events/Arrival") {
  static readonly layer = Layer.sync(Arrival, () => {
    const arrivals = new Map<string, { deadline: number; result: Deferred.Deferred<ArrivalOutcome> }>()

    return Arrival.of({
      start: Effect.fnUntraced(function* (reviewId) {
        const result = yield* Deferred.make<ArrivalOutcome>()
        const now = yield* Clock.currentTimeMillis
        for (const [id, arrival] of arrivals) {
          if (arrival.deadline <= now) arrivals.delete(id)
        }
        arrivals.set(reviewId, { deadline: now + arrivalDeadlineMs, result })
      }),
      wait: Effect.fnUntraced(function* (reviewId) {
        const arrival = arrivals.get(reviewId)
        if (arrival === undefined) return undefined
        const now = yield* Clock.currentTimeMillis
        const { result, deadline } = arrival
        if (yield* Deferred.isDone(result)) return yield* Deferred.await(result)
        if (now >= deadline) return disconnectedArrival(reviewId)
        return yield* Deferred.await(result).pipe(Effect.timeoutOrElse({
          duration: deadline - now,
          orElse: () => Effect.succeed(disconnectedArrival(reviewId)),
        }))
      }),
      report: Effect.fnUntraced(function* (report) {
        const now = yield* Clock.currentTimeMillis
        const arrival = arrivals.get(report.reviewId)
        if (arrival !== undefined && now < arrival.deadline) {
          yield* Deferred.succeed(arrival.result, browserOutcome(report))
        }
      }),
    })
  })
}
