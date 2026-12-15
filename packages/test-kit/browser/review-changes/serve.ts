import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { MediaGroup } from "@easter-review-desk-mcp/contract/http/media/group"
import { QueriesGroup } from "@easter-review-desk-mcp/contract/http/queries/group"
import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { LiveEvents } from "../../../../apps/server/src/events/live.ts"
import { deskRoutes } from "../../../../apps/server/src/http/desk-routes.ts"
import { postCommitHandlers } from "../../../../apps/server/src/http/events/post-commit.ts"
import { eventHandlers } from "../../../../apps/server/src/http/events/stream.ts"
import { mediaHandlers } from "../../../../apps/server/src/http/media/handler.ts"
import { queryHandlers } from "../../../../apps/server/src/http/queries/search-and-list.ts"
import type { ImageService } from "../../../../apps/server/src/media/images/service.ts"
import type { IntakeDelivery } from "../../../../apps/server/src/reviews/intake/delivery.ts"
import type { IntakeFolder } from "../../../../apps/server/src/reviews/intake/save.ts"
import type { MediaFinalizer } from "../../../../apps/server/src/storage/media.ts"
import { migrate } from "../../../../apps/server/src/storage/migrator.ts"
import { submissionsMigration } from "../../../../apps/server/src/submissions/migrations/submissions.ts"
import { tasksMigration } from "../../../../apps/server/src/tasks/migrations/tasks.ts"
import { openBatchStore } from "../../../../apps/server/test/reviews/batch/store.ts"
import { member, picture, zipFile } from "../../../../apps/server/test/reviews/intake/assets.ts"
import { base, form, json, upload } from "../../../../apps/server/test/reviews/intake/requests.ts"
import { buildFixture } from "./bundle.ts"
import { annotateCase, withdrawCase } from "./cases.ts"

const api = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, QueriesGroup, ReviewsGroup)

const openHttp = Effect.fnUntraced(function* (folder: string) {
  yield* migrate([tasksMigration, submissionsMigration])
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | IntakeDelivery | ImageService | MediaFinalizer
  >()
  const clock = yield* TestClock.make()
  const live = yield* Layer.build(LiveEvents.layer)
  const application = deskRoutes(api).pipe(
    Layer.provide([eventHandlers, postCommitHandlers, queryHandlers, mediaHandlers(folder)]),
    Layer.provideMerge(Layer.mergeAll(
      HttpServer.layerServices,
      Layer.succeedContext(Context.merge(live, Context.add(services, Clock.Clock, clock))),
    )),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application, { disableLogger: true })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return {
    handler: web.handler,
    request: Effect.fnUntraced(function* (path: string, init?: RequestInit, at?: number) {
      if (at !== undefined) yield* clock.setTime(at)
      return yield* Effect.promise(() => web.handler(new Request(new URL(path, "http://localhost").href, init)))
    }),
  }
})

const seed = Effect.fnUntraced(function* (
  request: Effect.Success<ReturnType<typeof openHttp>>["request"],
  folder: string,
) {
  const sql = yield* SqlClient.SqlClient
  const before = yield* picture(390, 10)
  const after = yield* picture(390, 20)
  const archive = yield* zipFile(folder, [
    member("regi/390.png", before),
    member("uj/390.png", after),
  ])
  const pairMeta = (reviewId: string, question: string, summary: string) => ({
    ...base,
    reviewId,
    kind: "before-after" as const,
    title: annotateCase.title,
    question,
    summary,
    issueKey: withdrawCase.issueKey,
    page: withdrawCase.page,
    tags: ["keppar"],
    sides: [
      { id: "a" as const, label: "Régi", images: [{ path: "regi/390.png", width: 390, commit: "commit-old" }] },
      { id: "b" as const, label: "Új", images: [{ path: "uj/390.png", width: 390, commit: "commit-new" }] },
    ],
  })

  const at = (time: number) => (path: string, init?: RequestInit) => request(path, init, time)

  yield* sql`INSERT OR IGNORE INTO review_identity (id) VALUES (${annotateCase.id})`
  yield* upload(
    at(Date.parse("2026-01-01T09:00:00Z")),
    form(pairMeta(annotateCase.id, annotateCase.question, annotateCase.summary), ["pair.zip", archive]),
    annotateCase.id,
  )

  const round1 = Date.parse("2026-01-01T10:00:00Z")
  const decided = Date.parse("2026-01-01T11:00:00Z")
  const round2 = Date.parse("2026-01-02T10:00:00Z")
  yield* sql`INSERT OR IGNORE INTO review_identity (id) VALUES (${withdrawCase.id})`
  yield* upload(
    at(round1),
    form(pairMeta(withdrawCase.id, withdrawCase.round1Question, withdrawCase.round1Summary), ["pair.zip", archive]),
    withdrawCase.id,
  )
  const decisionResponse = yield* request(`/api/reviews/${withdrawCase.id}/decisions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ outcome: withdrawCase.decisionOutcome, note: withdrawCase.decisionNote }),
  }, decided)
  if (decisionResponse.status !== 200) {
    throw new Error(`Seeding the decision failed: ${String(decisionResponse.status)} ${JSON.stringify(yield* json(decisionResponse))}`)
  }
  yield* upload(
    at(round2),
    form(pairMeta(withdrawCase.id, withdrawCase.round2Question, withdrawCase.round2Summary), ["pair.zip", archive]),
    withdrawCase.id,
  )
})

const tmpRoot = await mkdtemp(join(tmpdir(), "review-changes-"))
const webFolder = join(tmpRoot, "web")
const dataFolder = join(tmpRoot, "data")
await mkdir(webFolder, { recursive: true })
await mkdir(dataFolder, { recursive: true })

let running: ReturnType<typeof Bun.serve> | undefined
let stopped = false
function stop() {
  if (stopped) return
  stopped = true
  void running?.stop(true)
  void rm(tmpRoot, { recursive: true, force: true })
}
process.on("exit", () => {
  void rm(tmpRoot, { recursive: true, force: true })
})
process.on("SIGTERM", () => {
  stop()
  process.exit(0)
})
process.on("SIGINT", () => {
  stop()
  process.exit(0)
})

try {
  const dist = await buildFixture(webFolder)
  const index = Bun.file(join(dist, "index.html"))
  const assetFolder = join(dist, "assets")
  const assets = new Map((await readdir(assetFolder)).map((name) =>
    [name, Bun.file(join(assetFolder, name))] as const))
  await Effect.runPromise(openBatchStore(dataFolder, Effect.gen(function* () {
    const web = yield* openHttp(dataFolder)
    yield* seed(web.request, dataFolder)
    running = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      idleTimeout: 0,
      fetch(request) {
        const url = new URL(request.url)
        if (url.pathname.startsWith("/api/")) return web.handler(request)
        if (url.pathname === "/" || url.pathname === "/index.html") return new Response(index)
        if (url.pathname === "/favicon.ico") return new Response(null, { status: 204 })
        const asset = assets.get(url.pathname.replace(/^\/assets\//, ""))
        return url.pathname.startsWith("/assets/") && asset !== undefined
          ? new Response(asset)
          : new Response(null, { status: 404 })
      },
    })
    console.log(JSON.stringify({ url: running.url.origin }))
    return yield* Effect.never
  })))
} catch (error) {
  stop()
  throw error
}
