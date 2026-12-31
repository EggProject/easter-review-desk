import { Arrival, arrivalDeadlineMs } from "@easter-review-desk/event-delivery/arrival"
import { publishAfterCommit } from "@easter-review-desk/event-delivery/event-delivery"
import { type CommittedEvent, LiveEvents } from "@easter-review-desk/event-delivery/live"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { TestClock } from "effect/testing"

it.effect("publishes only committed changes in write order and releases the permit after failure", () => Effect.gen(function* () {
  const changes: string[] = []
  const publish = (name: string) => Effect.sync((): CommittedEvent => {
    changes.push("publish " + name)
    return { kind: "preferences" }
  })
  const failed = yield* Effect.flip(publishAfterCommit(Effect.fail("rolled back"), publish))
  expect(failed).toBe("rolled back")
  expect(changes).toStrictEqual([])
  const write = (name: string) => publishAfterCommit(Effect.sync(() => {
    changes.push("save " + name)
    return name
  }), publish)
  expect(yield* write("first")).toBe("first")
  expect(yield* write("second")).toBe("second")
  expect(changes).toStrictEqual(["save first", "publish first", "save second", "publish second"])
}).pipe(Effect.provide(LiveEvents.layer)))

it.effect("keeps the first browser report and closes an unanswered arrival at its deadline", () => Effect.gen(function* () {
  const arrivals = yield* Arrival
  expect(yield* arrivals.wait("missing")).toBeUndefined()
  yield* arrivals.start("answered")
  yield* arrivals.start("late")
  yield* arrivals.report({ reviewId: "answered", notified: true })
  yield* arrivals.report({ reviewId: "answered", notified: false, reason: "Permission was denied." })
  yield* TestClock.adjust(arrivalDeadlineMs)
  yield* arrivals.report({ reviewId: "late", notified: true })
  expect(yield* arrivals.wait("answered")).toEqual({ reviewId: "answered", notified: true, status: "granted" })
  expect(yield* arrivals.wait("late")).toMatchObject({ reviewId: "late", notified: false, status: "disconnected" })
}).pipe(Effect.provide(Arrival.layer)))
