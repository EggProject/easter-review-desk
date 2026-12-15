import { expect, it } from "@effect/vitest"
import { Session } from "@easter-review-desk-mcp/contract/domain/session"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { Effect, Schema } from "effect"
import { readReview } from "../../src/queries/review.ts"
import { openSessionHttp, openSessionStore } from "./http.ts"
import { seedReview } from "./reviews.ts"
import { announceWorker, openWorkerFolders, workers } from "./workers.ts"

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Session))
const read = Effect.fnUntraced(function* (server: URL, id: string) {
  const response = yield* Effect.promise(() => fetch(new URL(`/api/sessions/${encodeURIComponent(id)}`, server)))
  expect(response.status).toBe(200)
  return decode(yield* Effect.promise(() => response.text()))
})

it.live("reads the two stdio announcements by ID and keeps review IDs after an MCP restart", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => openSessionStore(folder, Effect.gen(function* () {
    yield* openWorkerFolders
    const { server, announcements } = yield* openSessionHttp(folder)
    const reviews = yield* Effect.forEach(workers, (worker) => Effect.gen(function* () {
      yield* Effect.promise(() => announceWorker(server.url, worker.id, worker.folder))
      expect(yield* read(server.url, worker.id)).toStrictEqual(worker)
      return yield* seedReview(folder, worker.id)
    }))
    expect(announcements.map((body) => decode(body))).toStrictEqual(workers)
    const renamed = "worker-restarted"
    yield* Effect.promise(() => announceWorker(server.url, renamed, workers[0].folder))
    expect(yield* read(server.url, renamed)).toEqual({ id: renamed, folder: workers[0].folder })
    for (const { id, sessionId } of reviews) {
      expect(yield* readReview(id)).toMatchObject({ id, sessionId })
    }
    expect(yield* read(server.url, workers[0].id)).toStrictEqual(workers[0])
  })))))

it.live("rejects invalid announcements and keeps the most recent folder for a repeated ID", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => openSessionStore(folder, Effect.gen(function* () {
    const { server } = yield* openSessionHttp(folder)
    const url = new URL("/api/sessions", server.url)
    const post = (body: unknown) => Effect.promise(() => fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }))
    expect((yield* post({ id: "", folder })).status).toBe(400)
    expect((yield* post({ id: "x", folder: 3 })).status).toBe(400)
    expect((yield* post({ id: "x", folder, role: "worker" })).status).toBe(400)
    const missing = yield* Effect.promise(() => fetch(new URL("/api/sessions/x", server.url)))
    expect(missing.status).toBe(404)
    expect((yield* post({ id: "x", folder })).status).toBe(200)
    const moved = `${folder}/Másik mappa`
    expect((yield* post({ id: "x", folder: moved })).status).toBe(200)
    expect(yield* read(server.url, "x")).toStrictEqual({ id: "x", folder: moved })
  })))))
