import { ArrivalResult } from "@easter-review-desk/http-contract/tasks/results"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, Schema } from "effect"
import { TestClock } from "effect/testing"
import goldens from "../../../../packages/contract/test/http/tasks/samples.json"
import { Arrival, arrivalDeadlineMs, arrivalRetentionMs } from "@easter-review-desk/event-delivery/arrival"

const decode = Schema.decodeUnknownSync(ArrivalResult)

it.effect("matches the review-arrival Chrome outcome and keeps waiting for a different ID", () =>
  Effect.gen(function* () {
    const arrival = yield* Arrival
    const expected = decode(goldens.arrivalConfirmed)
    yield* arrival.start(expected.reviewId)
    const waiting = yield* arrival.wait(expected.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    yield* arrival.report(decode({ ...expected, reviewId: "review-other" }))
    yield* TestClock.adjust(1)
    expect(waiting.pollUnsafe(), "report for review-other").toBeUndefined()
    yield* arrival.report(expected)
    expect(yield* Fiber.join(waiting), "Chrome report for review-arrival").toStrictEqual({
      ...expected, status: "granted",
    })
  }).pipe(Effect.provide(Arrival.layer)))

it.effect("completes a disconnected review-arrival at the TestClock deadline with the contract reason", () =>
  Effect.gen(function* () {
    const arrival = yield* Arrival
    const { reviewId } = decode(goldens.arrivalUnavailable)
    yield* arrival.start(reviewId)
    yield* TestClock.adjust(1)
    const waiting = yield* arrival.wait(reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    yield* TestClock.adjust(arrivalDeadlineMs - 2)
    expect(waiting.pollUnsafe(), "one millisecond before deadline").toBeUndefined()
    yield* TestClock.adjust(1)
    const expected = {
      reviewId, notified: false, status: "disconnected", reason: "No browser reported the notification outcome.",
    }
    expect(yield* Fiber.join(waiting), "deadline for review-arrival").toStrictEqual(expected)
    yield* arrival.report({ reviewId, notified: true })
    expect(yield* arrival.wait(reviewId)).toStrictEqual(expected)
  }).pipe(Effect.provide(Arrival.layer)))

it.effect("prunes expired unanswered arrivals and keeps completed results through their first lookup", () =>
  Effect.gen(function* () {
    const arrival = yield* Arrival
    const report = decode(goldens.arrivalConfirmed)
    const unreported = "review-unreported"
    const current = { ...report, reviewId: "review-current" }
    yield* arrival.start(report.reviewId)
    yield* arrival.start(unreported)
    yield* arrival.report(report)
    yield* TestClock.adjust(arrivalDeadlineMs - 1)
    yield* arrival.start(current.reviewId)

    yield* TestClock.adjust(1)
    yield* arrival.start("review-next")
    expect(yield* arrival.wait(unreported)).toBeUndefined()
    expect(yield* arrival.wait(report.reviewId)).toStrictEqual({ ...report, status: "granted" })
    yield* arrival.start("review-after-lookup")
    expect(yield* arrival.wait(report.reviewId)).toBeUndefined()
    yield* arrival.report(current)
    expect(yield* arrival.wait(current.reviewId)).toStrictEqual({ ...current, status: "granted" })
  }).pipe(Effect.provide(Arrival.layer)))

it.effect("expires each unread outcome at its retention deadline without another upload", () =>
  Effect.gen(function* () {
    const arrival = yield* Arrival
    const first = decode(goldens.arrivalConfirmed)
    const second = { ...first, reviewId: "review-second" }
    yield* arrival.start(first.reviewId)
    yield* arrival.start(second.reviewId)
    yield* arrival.report(first)
    yield* TestClock.adjust(1)
    yield* arrival.report(first)
    yield* arrival.report(second)

    yield* TestClock.adjust(arrivalRetentionMs - 1)
    expect(yield* arrival.wait(first.reviewId), "at the retention deadline").toBeUndefined()
    expect(yield* arrival.wait(second.reviewId), "one millisecond before expiry").toStrictEqual({
      ...second, status: "granted",
    })
  }).pipe(Effect.provide(Arrival.layer)))
