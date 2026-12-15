import { expect, it } from "@effect/vitest"
import { Effect, Fiber } from "effect"
import { TestClock } from "effect/testing"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openEventHttp } from "./http.ts"

const confirmed = { reviewId: "review-arrival", notified: true } as const
const denied = { reviewId: confirmed.reviewId, notified: false, reason: "Permission was denied." } as const
const unavailable = { ...denied, reason: "Notifications are unavailable." }
const other = { ...confirmed, reviewId: "review-other" }

const openReportHttp = Effect.gen(function* () {
  const { arrival, request } = yield* openEventHttp
  const report = (body: unknown, contentType = "application/json") => request("/api/events/arrival", {
    method: "POST",
    headers: { "content-type": contentType },
    body: JSON.stringify(body),
  })
  return { arrival, report }
})

it.effect("delivers the exact negative HTTP report to the matching ID only", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { arrival, report } = yield* openReportHttp
    const matching = yield* arrival.wait(denied.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    const separate = yield* arrival.wait(other.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    const response = yield* report(denied)
    expect(response.status).toBe(204)
    expect(yield* Effect.promise(() => response.text())).toBe("")
    expect(yield* Fiber.join(matching)).toStrictEqual(denied)
    expect(separate.pollUnsafe()).toBeUndefined()
    expect((yield* report(other)).status).toBe(204)
    expect(yield* Fiber.join(separate)).toStrictEqual(other)
  })))

it.effect("rejects invalid JSON reports and non-JSON writes without resolving the waiter", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { arrival, report } = yield* openReportHttp
    const waiting = yield* arrival.wait(confirmed.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    for (const payload of [
      { notified: true },
      { reviewId: confirmed.reviewId, notified: "true" },
      { reviewId: confirmed.reviewId, notified: false },
    ]) {
      expect((yield* report(payload)).status, JSON.stringify(payload)).toBe(400)
      expect(waiting.pollUnsafe()).toBeUndefined()
    }
    expect((yield* report(confirmed, "text/plain")).status).toBe(415)
    expect(waiting.pollUnsafe()).toBeUndefined()
    expect((yield* report(confirmed)).status).toBe(204)
    expect(yield* Fiber.join(waiting)).toStrictEqual(confirmed)
  })))

it.effect("accepts unmatched, duplicate and late reports without keeping them for later waiters", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { arrival, report } = yield* openReportHttp
    const separate = yield* arrival.wait(other.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    expect((yield* report(denied)).status).toBe(204)
    expect(separate.pollUnsafe()).toBeUndefined()
    const first = yield* arrival.wait(confirmed.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    expect(first.pollUnsafe()).toBeUndefined()
    expect((yield* report(confirmed)).status).toBe(204)
    expect((yield* report(denied)).status).toBe(204)
    expect(yield* Fiber.join(first)).toStrictEqual(confirmed)
    const next = yield* arrival.wait(confirmed.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    expect(next.pollUnsafe()).toBeUndefined()
    yield* TestClock.adjust(1_999)
    expect(next.pollUnsafe()).toBeUndefined()
    yield* TestClock.adjust(1)
    expect(yield* Fiber.join(next)).toStrictEqual(unavailable)
    const later = yield* arrival.wait(other.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    expect((yield* report(confirmed)).status).toBe(204)
    expect(later.pollUnsafe()).toBeUndefined()
    const retry = yield* arrival.wait(confirmed.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    expect(retry.pollUnsafe()).toBeUndefined()
    expect((yield* report(denied)).status).toBe(204)
    expect(yield* Fiber.join(retry)).toStrictEqual(denied)
    expect((yield* report(other)).status).toBe(204)
    expect(yield* Fiber.join(later)).toStrictEqual(other)
  })))
