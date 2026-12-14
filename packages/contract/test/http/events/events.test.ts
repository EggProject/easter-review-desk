import { it } from "@effect/vitest"
import { Effect, Layer, Result, Schema, Stream } from "effect"
import { HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiTest } from "effect/http-api"
import { expect } from "vitest"
import { LiveEvent } from "../../../src/http/events/events.ts"
import { EventsGroup } from "../../../src/http/events/group.ts"
import samples from "../tasks/samples.json"
import recordedEvents from "./samples.json"

it.effect("round trips the initial desk and saved changes for the event stream", () => Effect.sync(() => {
  for (const event of recordedEvents) expect(Schema.encodeSync(LiveEvent)(Schema.decodeUnknownSync(LiveEvent)(event))).toStrictEqual(event)
  expect(EventsGroup.identifier).toBe("events")
}))

it.effect("streams the snapshot and saved change through typed HTTP", () => {
  const api = HttpApi.make("desk").add(EventsGroup)
  const recorded = [
    { kind: "snapshot", state: { reviews: [samples.review], decisions: [], submissions: [], sessions: [samples.session], issues: [] } },
    { kind: "comment", reviewId: "r-round", comment: samples.comment },
  ]
  const events = recorded.map((event) => Schema.decodeUnknownSync(LiveEvent)(event))
  const handlers = HttpApiBuilder.group(api, "events", (group) => group.handle("stream", () => Effect.succeed(Stream.fromIterable(events))))
  return Effect.gen(function*() {
    const client = yield* HttpApiTest.groups(api, ["events"])
    const stream = yield* client.events.stream()
    expect(yield* Stream.runCollect(stream)).toStrictEqual(recorded)
  }).pipe(Effect.provide(Layer.mergeAll(handlers, HttpServer.layerServices)))
})

it.effect("rejects an unknown event kind at its field", () => Effect.sync(() => {
  const result = Schema.decodeUnknownResult(LiveEvent)({ kind: "unknown" })
  if (Result.isSuccess(result)) throw new Error("Expected decoding failure")
  expect(result.failure.message).toContain('["kind"]')
}))
