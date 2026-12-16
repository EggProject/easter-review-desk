import { it } from "@effect/vitest"
import { Effect, Layer, Result, Schema, Stream } from "effect"
import { HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiTest } from "effect/http-api"
import { expect } from "vitest"
import { ArrivalResult } from "../../../src/http/tasks/results.ts"
import { ArrivalOutcome } from "../../../src/http/events/arrival.ts"
import { LiveEvent, RedirectTarget } from "../../../src/http/events/events.ts"
import { EventsGroup } from "../../../src/http/events/group.ts"
import samples from "../tasks/samples.json"
import recordedEvents from "./samples.json"

it.effect("round trips the initial desk, saved changes and redirect requests for the event stream", () => Effect.sync(() => {
  for (const event of recordedEvents) expect(Schema.encodeSync(LiveEvent)(Schema.decodeUnknownSync(LiveEvent)(event))).toStrictEqual(event)
  expect(EventsGroup.identifier).toBe("events")
}))

it.effect("streams the snapshot and saved change through typed HTTP", () => {
  const api = HttpApi.make("review-desk").add(EventsGroup)
  const recorded = [
    { kind: "snapshot", state: { reviews: [samples.review], decisions: [], submissions: [], sessions: [samples.session], issues: [] } },
    { kind: "comment", reviewId: "r-round", comment: samples.comment },
  ]
  const events = recorded.map((event) => Schema.decodeUnknownSync(LiveEvent)(event))
  const reports: Array<typeof ArrivalResult.Type> = []
  const redirects: Array<typeof RedirectTarget.Type> = []
  const handlers = HttpApiBuilder.group(api, "events", (group) => group
    .handle("stream", () => Effect.succeed(Stream.fromIterable(events)))
    .handle("reportArrival", ({ payload }) => Effect.sync(() => { reports.push(payload) }))
    .handle("getArrivalOutcome", ({ params }) => Effect.succeed({
      reviewId: params.reviewId, notified: true, status: "granted",
    }))
    .handle("requestRedirect", ({ payload }) => Effect.sync(() => { redirects.push(payload) })))
  return Effect.gen(function*() {
    const client = yield* HttpApiTest.groups(api, ["events"])
    const stream = yield* client.events.stream()
    expect(yield* Stream.runCollect(stream)).toStrictEqual(recorded)
    const outcomes = [samples.arrivalConfirmed, samples.arrivalUnavailable]
    for (const outcome of outcomes) {
      const payload = Schema.decodeUnknownSync(ArrivalResult)(outcome)
      const [body, response] = yield* client.events.reportArrival({ payload, responseMode: "decoded-and-response" })
      expect(response.status).toBe(204)
      expect(body).toBeUndefined()
    }
    expect(reports).toStrictEqual(outcomes)
    expect(yield* client.events.getArrivalOutcome({ params: { reviewId: "review-arrival" } }))
      .toStrictEqual({ reviewId: "review-arrival", notified: true, status: "granted" })
    const targets = [{ review_id: "r-123" }, { screen: "decisions" }] as const
    for (const payload of targets) {
      const [body, response] = yield* client.events.requestRedirect({ payload, responseMode: "decoded-and-response" })
      expect(response.status).toBe(204)
      expect(body).toBeUndefined()
    }
    expect(redirects).toStrictEqual(targets)
  }).pipe(Effect.provide(Layer.mergeAll(handlers, HttpServer.layerServices)))
})

it("rejects unknown notification statuses and a granted outcome without delivery", () => {
  const decode = Schema.decodeUnknownResult(ArrivalOutcome)
  for (const status of ["unknown", "granted"]) {
    expect(Result.isFailure(decode({ reviewId: "review-arrival", status, notified: false, reason: "Denied" }))).toBe(true)
  }
})

it.effect("rejects redirect events with a missing title, an unknown screen, or multiple targets", () => Effect.sync(() => {
  for (const target of [
    { review_id: "r-123" },
    { screen: "other" },
    { review_id: "r-123", title: "Fizetési űrlap", screen: "inbox" },
  ]) {
    expect(Result.isFailure(Schema.decodeUnknownResult(LiveEvent)({ kind: "redirect", target }))).toBe(true)
  }
}))

it.effect("rejects an unknown event kind at its field", () => Effect.sync(() => {
  const result = Schema.decodeUnknownResult(LiveEvent)({ kind: "unknown" })
  if (Result.isSuccess(result)) throw new Error("Expected decoding failure")
  expect(result.failure.message).toContain('["kind"]')
}))
