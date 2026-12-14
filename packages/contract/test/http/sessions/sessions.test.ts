import { it } from "@effect/vitest"
import { Effect, Layer, Result, Schema } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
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

it.effect("refuses a third session key in the announcement, the read answer and the snapshot", () => {
  const withName = { ...samples.session, name: "coordinator" }
  const api = HttpApi.make("desk").add(SessionsGroup)
  const handlers = HttpApiBuilder.group(api, "sessions", (group) => group
    .handle("announce", ({ payload }) => Effect.succeed(payload))
    .handle("read", () => Effect.succeed(withName)))
  const routes = HttpApiBuilder.layer(api).pipe(Layer.provideMerge(Layer.mergeAll(handlers, HttpServer.layerServices)))
  return Effect.gen(function*() {
    const web = yield* Effect.acquireRelease(Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true })), (server) => Effect.promise(() => server.dispose()))
    const announced = yield* Effect.promise(() => web.handler(new Request("http://localhost/api/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(withName) })))
    expect(announced.status).toBe(400)
    const read = yield* Effect.promise(() => web.handler(new Request("http://localhost/api/sessions/worker-27")))
    expect(yield* Effect.promise(() => read.json())).toStrictEqual(samples.session)
    const snapshot = { kind: "snapshot", state: { reviews: [], decisions: [], submissions: [], sessions: [withName], issues: [] } }
    expect(Result.isFailure(Schema.decodeUnknownResult(LiveEvent)(snapshot))).toBe(true)
  }).pipe(Effect.scoped)
})
