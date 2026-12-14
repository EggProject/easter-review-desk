import { it } from "@effect/vitest"
import { Effect, Layer, Result, Schema } from "effect"
import { HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiTest } from "effect/http-api"
import { expect } from "vitest"
import { Session } from "../../../src/domain/session.ts"
import { LiveEvent } from "../../../src/http/events/events.ts"
import { SessionsGroup } from "../../../src/http/sessions/group.ts"
import samples from "../tasks/samples.json"

it.effect("announces and reads the session over typed HTTP", () => {
  const api = HttpApi.make("desk").add(SessionsGroup)
  const handlers = HttpApiBuilder.group(api, "sessions", (group) => group
    .handle("announce", ({ payload }) => Effect.succeed(payload))
    .handle("read", () => Effect.succeed(Schema.decodeUnknownSync(Session)(samples.session))))
  return Effect.gen(function*() {
    const client = yield* HttpApiTest.groups(api, ["sessions"])
    const session = Schema.decodeUnknownSync(Session)(samples.session)
    expect(yield* client.sessions.announce({ payload: session })).toStrictEqual(samples.session)
    expect(yield* client.sessions.read({ params: { sessionId: "worker-27" } })).toStrictEqual(samples.session)
  }).pipe(Effect.provide(Layer.mergeAll(handlers, HttpServer.layerServices)))
})

it.effect("keeps exactly the session identifier and folder in the stream snapshot", () => Effect.sync(() => {
  const session = Schema.decodeUnknownSync(Session)(samples.session)
  expect(Schema.encodeSync(Session)(session)).toStrictEqual(samples.session)
  expect(Object.keys(session).sort()).toStrictEqual(["folder", "id"])
  const snapshot = { kind: "snapshot", state: { reviews: [], decisions: [], submissions: [], sessions: [samples.session], issues: [] } }
  expect(Schema.encodeSync(LiveEvent)(Schema.decodeUnknownSync(LiveEvent)(snapshot))).toStrictEqual(snapshot)
}))

it.effect("refuses a session with a third key through the group schemas and the snapshot", () => Effect.sync(() => {
  // The group declares this imported schema for the announce payload and the read success, and its endpoint properties hold top schemas the decoder rejects.
  const announcePayload = Session
  const readSuccess = Session
  const withName = { ...samples.session, name: "coordinator" }
  expect(Result.isFailure(Schema.decodeUnknownResult(announcePayload)(withName))).toBe(true)
  expect(Result.isFailure(Schema.decodeUnknownResult(readSuccess)(withName))).toBe(true)
  const snapshot = { kind: "snapshot", state: { reviews: [], decisions: [], submissions: [], sessions: [withName], issues: [] } }
  expect(Result.isFailure(Schema.decodeUnknownResult(LiveEvent)(snapshot))).toBe(true)
}))
