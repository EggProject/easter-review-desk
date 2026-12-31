import { it } from "@effect/vitest"
import { Effect, Layer, Result, Schema } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiTest } from "effect/http-api"
import { expect } from "vitest"
import { Session } from "@easter-review-desk/domain-schemas/session"
import { LiveEvent } from "@easter-review-desk/http-contract/events/events"
import { SessionsGroup } from "@easter-review-desk/http-contract/sessions/group"

const identity = { id: "worker-27" }
const snapshotSession = { ...identity, folder: "" }

it.effect("announces and reads the session over typed HTTP", () => {
  const api = HttpApi.make("review-desk").add(SessionsGroup)
  const handlers = HttpApiBuilder.group(api, "sessions", (group) => group
    .handle("announce", ({ payload }) => Effect.succeed(payload))
    .handle("read", ({ params }) => Effect.succeed({ id: params.sessionId })))
  return Effect.gen(function*() {
    const client = yield* HttpApiTest.groups(api, ["sessions"])
    expect(yield* client.sessions.announce({ payload: identity })).toStrictEqual(identity)
    expect(yield* client.sessions.read({ params: { sessionId: identity.id } })).toStrictEqual(identity)
  }).pipe(Effect.provide(Layer.mergeAll(handlers, HttpServer.layerServices)))
})

it.effect("keeps exactly the session identifier and folder in the stream snapshot", () => Effect.sync(() => {
  const session = Schema.decodeUnknownSync(Session)(snapshotSession)
  expect(Schema.encodeSync(Session)(session)).toStrictEqual(snapshotSession)
  expect(Object.keys(session).sort()).toStrictEqual(["folder", "id"])
  const snapshot = { kind: "snapshot", state: { reviews: [], decisions: [], submissions: [], sessions: [snapshotSession], issues: [] } }
  expect(Schema.encodeSync(LiveEvent)(Schema.decodeUnknownSync(LiveEvent)(snapshot))).toStrictEqual(snapshot)
}))

it.effect("rejects extra keys in announcements and snapshots and serves only the ID", () => {
  const api = HttpApi.make("review-desk").add(SessionsGroup)
  const handlers = HttpApiBuilder.group(api, "sessions", (group) => group
    .handle("announce", ({ payload }) => Effect.succeed(payload))
    .handle("read", () => Effect.succeed(identity)))
  const routes = HttpApiBuilder.layer(api).pipe(Layer.provideMerge(Layer.mergeAll(handlers, HttpServer.layerServices)))
  return Effect.gen(function*() {
    const web = yield* Effect.acquireRelease(Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true })), (server) => Effect.promise(() => server.dispose()))
    for (const payload of [snapshotSession, { ...identity, name: "coordinator" }]) {
      const announced = yield* Effect.promise(() => web.handler(new Request("http://localhost/api/sessions", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      })))
      expect(announced.status).toBe(400)
    }
    const read = yield* Effect.promise(() => web.handler(new Request("http://localhost/api/sessions/worker-27")))
    expect(yield* Effect.promise(() => read.json())).toStrictEqual(identity)
    const snapshot = { kind: "snapshot", state: { reviews: [], decisions: [], submissions: [], sessions: [{ ...snapshotSession, name: "coordinator" }], issues: [] } }
    expect(Result.isFailure(Schema.decodeUnknownResult(LiveEvent)(snapshot))).toBe(true)
  }).pipe(Effect.scoped)
})
