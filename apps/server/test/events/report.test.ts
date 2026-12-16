import { expect, it } from "@effect/vitest"
import { Deferred, Effect, Fiber } from "effect"
import { TestClock } from "effect/testing"
import { arrivalDeadlineMs } from "../../src/events/arrival.ts"
import { IntakeDelivery } from "../../src/reviews/intake/delivery.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { form, json, textItem, upload } from "../reviews/intake/requests.ts"
import { openFrames } from "./frames.ts"
import { openEventHttp } from "./http.ts"

const confirmed = { reviewId: "review-arrival", notified: true } as const
const denied = { reviewId: confirmed.reviewId, notified: false, reason: "Permission was denied." } as const
const other = { ...confirmed, reviewId: "review-other" }

const openReportHttp = Effect.map(openEventHttp, ({ arrival, request }) => {
  const report = (body: unknown, contentType = "application/json") => request("/api/events/arrival", {
    method: "POST",
    headers: { "content-type": contentType },
    body: JSON.stringify(body),
  })
  const outcome = (reviewId: string) => request(`/api/events/arrival/${encodeURIComponent(reviewId)}`)
  return { arrival, report, outcome, request }
})

it.effect("delivers the exact negative HTTP report to the matching ID only", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { arrival, report } = yield* openReportHttp
    yield* arrival.start(denied.reviewId)
    yield* arrival.start(other.reviewId)
    const matching = yield* arrival.wait(denied.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    const separate = yield* arrival.wait(other.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    const response = yield* report(denied)
    expect(response.status).toBe(204)
    expect(yield* Effect.promise(() => response.text())).toBe("")
    expect(yield* Fiber.join(matching)).toStrictEqual({ ...denied, status: "denied" })
    expect(separate.pollUnsafe()).toBeUndefined()
    expect((yield* report(other)).status).toBe(204)
    expect(yield* Fiber.join(separate)).toStrictEqual({ ...other, status: "granted" })
  })))

it.effect("rejects invalid JSON reports and non-JSON writes without resolving the waiter", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { arrival, report } = yield* openReportHttp
    yield* arrival.start(confirmed.reviewId)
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
    expect(yield* Fiber.join(waiting)).toStrictEqual({ ...confirmed, status: "granted" })
  })))

it.effect("ignores unmatched and duplicate reports and gives a new arrival its own deadline", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { arrival, report } = yield* openReportHttp
    expect((yield* report(denied)).status).toBe(204)
    yield* arrival.start(confirmed.reviewId)
    const first = yield* arrival.wait(confirmed.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    expect(first.pollUnsafe()).toBeUndefined()
    expect((yield* report(confirmed)).status).toBe(204)
    expect((yield* report(denied)).status).toBe(204)
    expect(yield* Fiber.join(first)).toStrictEqual({ ...confirmed, status: "granted" })
    expect(yield* arrival.wait(confirmed.reviewId)).toStrictEqual({ ...confirmed, status: "granted" })
    yield* arrival.start(confirmed.reviewId)
    const next = yield* arrival.wait(confirmed.reviewId).pipe(Effect.forkChild({ startImmediately: true }))
    expect(next.pollUnsafe()).toBeUndefined()
    yield* TestClock.adjust(arrivalDeadlineMs - 1)
    expect(next.pollUnsafe()).toBeUndefined()
    yield* TestClock.adjust(1)
    expect(yield* Fiber.join(next)).toMatchObject({ reviewId: confirmed.reviewId, status: "disconnected" })
  })))

it.effect("keeps an immediate browser report past the deadline and another upload before the first lookup", () =>
  inBatchStore(() => Effect.gen(function* () {
    const reported = yield* Deferred.make<"window">()
    const { outcome, report, request } = yield* openReportHttp.pipe(Effect.provideService(IntakeDelivery, {
      deliver: () => Deferred.await(reported),
    }))
    const next = yield* openFrames(request)
    expect((yield* next).kind).toBe("snapshot")
    const uploading = yield* upload(request, form(textItem), "arrival").pipe(Effect.forkChild)
    const event = yield* next
    if (event.kind !== "review") throw new Error("Expected the saved review event")
    const reviewId = event.review.id
    expect((yield* report({ reviewId, notified: true })).status).toBe(204)
    expect(uploading.pollUnsafe()).toBeUndefined()
    yield* TestClock.adjust(arrivalDeadlineMs)
    const anotherUpload = yield* upload(request, form(textItem), "another arrival").pipe(Effect.forkChild)
    const anotherEvent = yield* next
    if (anotherEvent.kind !== "review") throw new Error("Expected the second saved review event")
    expect(anotherEvent.review.id).not.toBe(reviewId)
    yield* Deferred.succeed(reported, "window")
    expect((yield* Fiber.join(uploading)).reviewId).toBe(reviewId)
    expect((yield* Fiber.join(anotherUpload)).reviewId).toBe(anotherEvent.review.id)
    const response = yield* outcome(reviewId)
    expect(response.status).toBe(200)
    expect(yield* json(response)).toStrictEqual({ reviewId, notified: true, status: "granted" })
  })))

it.effect.each([
  { reason: "Permission was denied.", status: "denied" },
  { reason: "Permission was not requested.", status: "not-requested" },
  { reason: "Notifications are unavailable.", status: "insecure-or-unsupported" },
  { reason: "Notification could not be shown.", status: "unavailable" },
])("returns the typed browser refusal for the saved ID (%#)", ({ reason, status }) =>
  inBatchStore(() => Effect.gen(function* () {
    const { outcome, report, request } = yield* openReportHttp
    const { reviewId } = yield* upload(request, form(textItem), "arrival")
    expect((yield* report({ reviewId, notified: false, reason })).status).toBe(204)
    const response = yield* outcome(reviewId)
    expect(response.status).toBe(200)
    expect(yield* json(response)).toStrictEqual({ reviewId, notified: false, status, reason })
  })))

it.effect("returns a typed timeout for a saved ID and 404 for an unknown ID", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { outcome, request } = yield* openReportHttp
    const { reviewId } = yield* upload(request, form(textItem), "arrival")
    yield* TestClock.adjust(arrivalDeadlineMs)
    const response = yield* outcome(reviewId)
    expect(response.status).toBe(200)
    expect(yield* json(response)).toStrictEqual({
      reviewId, notified: false, status: "disconnected", reason: "No browser reported the notification outcome.",
    })
    const missing = yield* outcome(other.reviewId)
    expect(missing.status).toBe(404)
    expect(yield* json(missing)).toStrictEqual({ _tag: "ReviewNotFound", reviewId: other.reviewId, reason: "missing-review" })
  })))
