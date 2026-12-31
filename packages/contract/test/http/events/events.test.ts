import { it } from "@effect/vitest"
import { Effect, Layer, Result, Schema, Stream } from "effect"
import { HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiTest } from "effect/http-api"
import { expect } from "vitest"
import { ArrivalResult } from "@easter-review-desk/http-contract/tasks/results"
import { ArrivalOutcome } from "@easter-review-desk/http-contract/events/arrival"
import { LiveEvent } from "@easter-review-desk/http-contract/events/events"
import { EventsGroup } from "@easter-review-desk/http-contract/events/group"
import samples from "../tasks/samples.json"
import recordedEvents from "./samples.json"

it.effect("round trips the initial desk and saved changes for the event stream", () => Effect.sync(() => {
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
  const handlers = HttpApiBuilder.group(api, "events", (group) => group
    .handle("stream", () => Effect.succeed(Stream.fromIterable(events)))
    .handle("reportArrival", ({ payload }) => Effect.sync(() => { reports.push(payload) }))
    .handle("getArrivalOutcome", ({ params }) => Effect.succeed({
      reviewId: params.reviewId, notified: true, status: "granted",
    })))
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
  }).pipe(Effect.provide(Layer.mergeAll(handlers, HttpServer.layerServices)))
})

it("rejects unknown notification statuses and a granted outcome without delivery", () => {
  const decode = Schema.decodeUnknownResult(ArrivalOutcome)
  for (const status of ["unknown", "granted"]) {
    expect(Result.isFailure(decode({ reviewId: "review-arrival", status, notified: false, reason: "Denied" }))).toBe(true)
  }
})

it.effect("rejects an unknown event kind at its field", () => Effect.sync(() => {
  const result = Schema.decodeUnknownResult(LiveEvent)({ kind: "unknown" })
  if (Result.isSuccess(result)) throw new Error("Expected decoding failure")
  expect(result.failure.message).toContain('["kind"]')
}))

it("accepts only a payload-free preferences notification", () => {
  const decode = Schema.decodeUnknownResult(LiveEvent)
  expect(decode({ kind: "preferences" })).toEqual(Result.succeed({ kind: "preferences" }))
  for (const extra of [{ userId: "person" }, { mode: "light" }, { data: {} }]) {
    expect(Result.isFailure(decode({ kind: "preferences", ...extra }))).toBe(true)
  }
})
