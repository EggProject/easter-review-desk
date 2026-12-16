import { expect, it } from "@effect/vitest"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { SessionIdentity } from "@easter-review-desk-mcp/contract/http/sessions/group"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { Effect, Schema } from "effect"
import { openSessionHttp, openSessionStore } from "./http.ts"
import { seedReview } from "./reviews.ts"
import { openWorkers } from "./workers.ts"

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(SessionIdentity))
const decodeReview = Schema.decodeUnknownSync(SnapshotResponse)
const read = Effect.fnUntraced(function* (server: URL, id: string) {
  const response = yield* Effect.promise(() => fetch(new URL(`/api/sessions/${encodeURIComponent(id)}`, server)))
  expect(response.status).toBe(200)
  return decode(yield* Effect.promise(() => response.text()))
})

it.live("reads the two stdio announcements by ID and keeps review IDs after an MCP restart", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => openSessionStore(folder, Effect.gen(function* () {
    const { workers, announceWorker } = yield* openWorkers
    const { server, announcements, reviews: reviewHttp } = yield* openSessionHttp(folder)
    const reviews = yield* Effect.forEach(workers, ({ id, cwd }, index) => Effect.gen(function* () {
      yield* Effect.promise(() => announceWorker(server.url, id, cwd))
      const announced = decode(announcements[index])
      expect(announced).toStrictEqual({ id })
      expect(yield* read(server.url, id)).toStrictEqual(announced)
      return yield* seedReview(reviewHttp, announced.id)
    }))
    expect(announcements).toHaveLength(2)
    const renamed = "worker-restarted"
    yield* Effect.promise(() => announceWorker(server.url, renamed, workers[0].cwd))
    expect(announcements.slice(2).map((body) => decode(body))).toStrictEqual([{ id: renamed }])
    expect(yield* read(server.url, renamed)).toStrictEqual({ id: renamed })
    for (const review of reviews) {
      const response = yield* Effect.promise(() => fetch(new URL(`/api/reviews/${review.id}`, server.url)))
      expect(response.status).toBe(200)
      expect(decodeReview(yield* Effect.promise(() => response.json()))).toMatchObject(review)
      expect(yield* read(server.url, review.sessionId)).toStrictEqual({ id: review.sessionId })
    }
  })))))

it.live("returns typed refusals and accepts a repeated one-character ID", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => openSessionStore(folder, Effect.gen(function* () {
    const { server } = yield* openSessionHttp(folder)
    const url = new URL("/api/sessions", server.url)
    const post = (body: unknown) => Effect.promise(() => fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }))
    const required = yield* post({ id: "" })
    expect(required.status).toBe(400)
    expect(yield* Effect.promise(() => required.json())).toStrictEqual({
      _tag: "SessionIdRequired", message: "A session ID is required.",
    })
    expect((yield* post({ id: 3 })).status).toBe(400)
    expect((yield* post({ id: "x", role: "worker" })).status).toBe(400)
    const missing = yield* Effect.promise(() => fetch(new URL("/api/sessions/x", server.url)))
    expect(missing.status).toBe(404)
    expect(yield* Effect.promise(() => missing.json())).toStrictEqual({
      _tag: "SessionNotFound", message: "Session not found.",
    })
    for (const id of ["x", "x"]) {
      const accepted = yield* post({ id })
      expect(accepted.status).toBe(200)
      expect(decode(yield* Effect.promise(() => accepted.text()))).toStrictEqual({ id })
    }
    expect(yield* read(server.url, "x")).toStrictEqual({ id: "x" })
  })))))
