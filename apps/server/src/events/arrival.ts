import type { ArrivalOutcome } from "@easter-review-desk-mcp/contract/http/events/arrival"
import type { ArrivalResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import { Clock, Context, Deferred, Effect, Layer } from "effect"

export const arrivalDeadlineMs = 2_000
export const arrivalRetentionMs = 60_000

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
  static readonly layer = Layer.effect(Arrival, Effect.gen(function* () {
    const scope = yield* Effect.scope
    const arrivals = new Map<string, {
      deadline: number
      result: Deferred.Deferred<ArrivalOutcome>
      read: boolean
    }>()

    return Arrival.of({
      start: Effect.fnUntraced(function* (reviewId) {
        const result = yield* Deferred.make<ArrivalOutcome>()
        const now = yield* Clock.currentTimeMillis
        for (const [id, arrival] of arrivals) {
          // A report can arrive before the upload response reaches its caller.
          if (arrival.deadline <= now && (arrival.read || !Deferred.isDoneUnsafe(arrival.result))) arrivals.delete(id)
        }
        arrivals.set(reviewId, { deadline: now + arrivalDeadlineMs, result, read: false })
      }),
      wait: Effect.fnUntraced(function* (reviewId) {
        const arrival = arrivals.get(reviewId)
        if (arrival === undefined) return undefined
        const now = yield* Clock.currentTimeMillis
        const { result, deadline } = arrival
        const reported = Deferred.await(result).pipe(Effect.map((outcome) => {
          arrival.read = true
          return outcome
        }))
        if (yield* Deferred.isDone(result)) return yield* reported
        if (now >= deadline) return disconnectedArrival(reviewId)
        return yield* reported.pipe(Effect.timeoutOrElse({
          duration: deadline - now,
          orElse: () => Effect.succeed(disconnectedArrival(reviewId)),
        }))
      }),
      report: Effect.fnUntraced(function* (report) {
        const now = yield* Clock.currentTimeMillis
        const { reviewId } = report
        const arrival = arrivals.get(reviewId)
        if (arrival === undefined || now >= arrival.deadline) return
        if (!(yield* Deferred.succeed(arrival.result, browserOutcome(report)))) return
        yield* Effect.sleep(arrivalRetentionMs).pipe(
          Effect.andThen(Effect.sync(() => {
            if (arrivals.get(reviewId) === arrival && !arrival.read) arrivals.delete(reviewId)
          })),
          Effect.forkIn(scope, { startImmediately: true }),
        )
      }, Effect.uninterruptible),
    })
  }))
}
