import { ArrivalResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, Schema } from "effect"
import { TestClock } from "effect/testing"
import goldens from "../../../../packages/contract/test/http/tasks/samples.json"
import { Arrival, arrivalDeadlineMs } from "../../src/events/arrival.ts"

const decode = Schema.decodeUnknownSync(ArrivalResult)

it.effect("matches the review-arrival Chrome outcome and keeps waiting for a different ID", () =>
  Effect.gen(function* () {
    const arrival = yield* Arrival
    const expected = decode(goldens.arrivalConfirmed)
    const waiting = yield* arrival.wait(expected.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    yield* arrival.report(decode({ ...expected, reviewId: "review-other" }))
    yield* TestClock.adjust(1)
    expect(waiting.pollUnsafe(), "report for review-other").toBeUndefined()
    yield* arrival.report(expected)
    expect(yield* Fiber.join(waiting), "Chrome report for review-arrival").toStrictEqual(goldens.arrivalConfirmed)
  }).pipe(Effect.provide(Arrival.layer)))

it.effect("completes a disconnected review-arrival at the TestClock deadline with the contract reason", () =>
  Effect.gen(function* () {
    const arrival = yield* Arrival
    const expected = decode(goldens.arrivalUnavailable)
    const waiting = yield* arrival.wait(expected.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    yield* TestClock.adjust(arrivalDeadlineMs - 1)
    expect(waiting.pollUnsafe(), "one millisecond before deadline").toBeUndefined()
    yield* TestClock.adjust(1)
    expect(yield* Fiber.join(waiting), "deadline for review-arrival").toStrictEqual(goldens.arrivalUnavailable)
  }).pipe(Effect.provide(Arrival.layer)))
