import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { frameBindingPath } from "@easter-review-desk-mcp/contract/frame/messages"
import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { MediaGroup } from "@easter-review-desk-mcp/contract/http/media/group"
import { QueriesGroup } from "@easter-review-desk-mcp/contract/http/queries/group"
import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { SubmissionsGroup } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { Clock, Context, DateTime, Effect, FileSystem, Layer, Option } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { openBatchStore } from "../../../../apps/server/test/reviews/batch/store.ts"
import { Arrival } from "../../../../apps/server/src/events/arrival.ts"
import { LiveEvents } from "../../../../apps/server/src/events/live.ts"
import { deskRoutes } from "../../../../apps/server/src/http/desk-routes.ts"
import { eventHandlers } from "../../../../apps/server/src/http/events/stream.ts"
import { htmlRoutes } from "../../../../apps/server/src/http/html/routes.ts"
import { mediaHandlers } from "../../../../apps/server/src/http/media/handler.ts"
import { postCommitHandlers } from "../../../../apps/server/src/http/events/post-commit.ts"
import { queryHandlers } from "../../../../apps/server/src/http/queries/search-and-list.ts"
import { submissionHandlers } from "../../../../apps/server/src/http/submissions/handlers.ts"
import { ImageService } from "../../../../apps/server/src/media/images/service.ts"
import { IntakeDelivery } from "../../../../apps/server/src/reviews/intake/delivery.ts"
import { IntakeFolder } from "../../../../apps/server/src/reviews/intake/save.ts"
import { MediaFinalizer } from "../../../../apps/server/src/storage/media.ts"
import { migrate } from "../../../../apps/server/src/storage/migrator.ts"
import { submissionsMigration } from "../../../../apps/server/src/submissions/migrations/submissions.ts"
import { tasksMigration } from "../../../../apps/server/src/tasks/migrations/tasks.ts"
import { tempFolder } from "../../src/effect/temp-folder.ts"

const bundleFolder = process.env["APP_ROUTES_BUNDLE"]
if (bundleFolder === undefined) throw new Error("APP_ROUTES_BUNDLE must point to the built application")
const indexFile = Bun.file(join(bundleFolder, "index.html"))
const assetFolder = join(bundleFolder, "assets")
const assetNames = await readdir(assetFolder)
const assets = new Map(assetNames.map((name) => [`/assets/${name}`, Bun.file(join(assetFolder, name))]))
const initialTime = Date.UTC(2026, 11, 11, 20, 30)

const api = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, QueriesGroup, ReviewsGroup, SubmissionsGroup)
const termination = Promise.withResolvers<undefined>()
const terminate = () => {
  termination.resolve(undefined)
}
process.on("SIGTERM", terminate)
process.on("SIGINT", terminate)

try {
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const dataFolder = yield* tempFolder
    yield* openBatchStore(dataFolder, Effect.gen(function* () {
      yield* migrate([tasksMigration, submissionsMigration])
      const services = yield* Effect.context<
        FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | IntakeDelivery | ImageService | MediaFinalizer
      >()
      const clock = yield* TestClock.make()
      yield* clock.setTime(initialTime)
      const live = yield* Layer.build(Layer.mergeAll(LiveEvents.layer, Arrival.layer))
      const application = deskRoutes(api).pipe(
        Layer.provide([mediaHandlers(dataFolder), queryHandlers, eventHandlers, postCommitHandlers, submissionHandlers(dataFolder)]),
        Layer.provideMerge(Layer.mergeAll(
          HttpServer.layerServices,
          Layer.succeedContext(Context.merge(live, Context.add(services, Clock.Clock, clock)))
        ))
      )
      const web = yield* Effect.acquireRelease(
        Effect.sync(() => HttpRouter.toWebHandler(application, { disableLogger: true })),
        ({ dispose }) => Effect.promise(dispose)
      )
      yield* Effect.promise(web.ready)

      const routing: { handler: ((request: Request) => Response | Promise<Response>) | undefined } = { handler: undefined }
      const server = yield* Effect.acquireRelease(
        Effect.sync(() => Bun.serve({
          hostname: "127.0.0.1",
          port: 0,
          idleTimeout: 0,
          fetch: (request) => routing.handler?.(request) ?? new Response(null, { status: 503 }),
        })),
        (running) => Effect.promise(() => running.stop(true))
      )
      const origin = server.url.origin
      const htmlApplication = htmlRoutes(dataFolder, new URL(origin)).pipe(
        Layer.provideMerge(Layer.mergeAll(
          HttpServer.layerServices,
          Layer.succeedContext(Context.add(services, Clock.Clock, clock))
        ))
      )
      const html = yield* Effect.acquireRelease(
        Effect.sync(() => HttpRouter.toWebHandler(htmlApplication, { disableLogger: true })),
        ({ dispose }) => Effect.promise(dispose)
      )
      yield* Effect.promise(html.ready)

      routing.handler = async (request) => {
        const url = new URL(request.url)
        const clockHeader = request.headers.get("x-test-clock")
        if (clockHeader !== null) {
          const parsed = DateTime.make(clockHeader)
          if (Option.isNone(parsed)) return new Response(null, { status: 400 })
          await Effect.runPromise(clock.setTime(DateTime.toEpochMillis(parsed.value)))
        }
        if (url.pathname === "/fixture/clock") return new Response(null, { status: 204 })
        if (url.pathname.startsWith("/api/")) return web.handler(request)
        if (url.pathname.startsWith("/html/") || url.pathname === frameBindingPath) {
          return html.handler(request)
        }
        if (url.pathname === "/" || url.pathname === "/index.html") return new Response(indexFile)
        if (url.pathname === "/favicon.ico") return new Response(null, { status: 204 })
        const asset = assets.get(url.pathname)
        return asset === undefined ? new Response(null, { status: 404 }) : new Response(asset)
      }
      yield* Effect.sync(() => { console.log(JSON.stringify({ url: origin })) })
      return yield* Effect.promise(() => termination.promise)
    }))
  })))
} finally {
  process.off("SIGTERM", terminate)
  process.off("SIGINT", terminate)
}
