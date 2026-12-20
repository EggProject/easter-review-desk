import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { frameBindingPath, htmlPrefix } from "@easter-review-desk-mcp/contract/frame/messages"
import { config as settings, fixtureLogs } from "../../src/config.ts"
import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { MediaGroup } from "@easter-review-desk-mcp/contract/http/media/group"
import { QueriesGroup, queriesPrefix } from "@easter-review-desk-mcp/contract/http/queries/group"
import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { SubmissionsGroup } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { Clock, Context, DateTime, Effect, FileSystem, Layer, Option } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { Arrival } from "../../src/events/arrival.ts"
import { LiveEvents } from "../../src/events/live.ts"
import { deskRoutes } from "../../src/http/desk-routes.ts"
import { eventHandlers } from "../../src/http/events/stream.ts"
import { htmlRoutes } from "../../src/http/html/routes.ts"
import { mediaHandlers } from "../../src/http/media/handler.ts"
import { postCommitHandlers } from "../../src/http/events/post-commit.ts"
import { queryHandlers } from "../../src/http/queries/search-and-list.ts"
import { submissionHandlers } from "../../src/http/submissions/handlers.ts"
import { ImageService } from "../../src/media/images/service.ts"
import { IntakeFolder } from "../../src/reviews/intake/save.ts"
import { MediaFinalizer } from "../../src/storage/media.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { submissionsMigration } from "../../src/submissions/migrations/submissions.ts"
import { tasksMigration } from "../../src/tasks/migrations/tasks.ts"
import { inBatchStore, openBatchStore } from "../reviews/batch/store.ts"

const bundleFolder = process.argv[2]
if (!bundleFolder) throw new Error("Expected the built application's directory")
const indexFile = Bun.file(join(bundleFolder, settings.static.index))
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
  const serve = (dataFolder: string) => Effect.gen(function* () {
    yield* migrate([tasksMigration, submissionsMigration])
    const services = yield* Effect.context<
      FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer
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
      Effect.sync(() => HttpRouter.toWebHandler(application.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })),
      ({ dispose }) => Effect.promise(dispose)
    )
    yield* Effect.promise(web.ready)

    const routing: { handler: ((request: Request) => Response | Promise<Response>) | undefined } = { handler: undefined }
    const server = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.serve({
        hostname: kit.fixtures.host,
        port: kit.fixtures.port,
        idleTimeout: settings.idleSeconds,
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
      Effect.sync(() => HttpRouter.toWebHandler(htmlApplication.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })),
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
      if (url.pathname.startsWith(`${queriesPrefix}/`)) return web.handler(request)
      if (url.pathname.startsWith(htmlPrefix) || url.pathname === frameBindingPath) {
        return html.handler(request)
      }
      if (url.pathname === settings.static.rootPath || url.pathname === settings.static.indexPath) return new Response(indexFile)
      if (url.pathname === "/favicon.ico") return new Response(null, { status: 204 })
      const asset = assets.get(url.pathname)
      return asset === undefined ? new Response(null, { status: 404 }) : new Response(asset)
    }
    yield* Effect.sync(() => { console.log(JSON.stringify({ url: origin })) })
    return yield* Effect.promise(() => termination.promise)
  })
  const folder = process.argv[3]
  await Effect.runPromise(folder ? openBatchStore(folder, serve(folder)) : inBatchStore(serve))
} finally {
  process.off("SIGTERM", terminate)
  process.off("SIGINT", terminate)
}
