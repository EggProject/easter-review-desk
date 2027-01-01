import { config as transportSettings, config as settings, fixtureLogs } from "../../src/settings.ts"
import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { routeFixture } from "@easter-review-desk/test-fixtures/server/app-routes/serve"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { pathToFileURL } from "node:url"
import { EventsGroup } from "@easter-review-desk/http-contract/events/group"
import { MediaGroup } from "@easter-review-desk/http-contract/media/group"
import { QueriesGroup } from "@easter-review-desk/http-contract/queries/group"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { SubmissionsGroup } from "@easter-review-desk/http-contract/submissions/group"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { deskRoutes } from "@easter-review-desk/hyper-transport/http/desk-routes"
import { eventHandlers } from "@easter-review-desk/event-delivery/event-delivery"
import { htmlRoutes } from "@easter-review-desk/hyper-transport/http/html/routes"
import { mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { postCommitHandlers } from "@easter-review-desk/hyper-transport/http/reviews"
import { queryHandlers } from "@easter-review-desk/hyper-transport/http/queries/search-and-list"
import { submissionHandlers } from "@easter-review-desk/hyper-transport/http/submissions/handlers"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { loadStatic } from "../../src/runtime/settings.ts"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { inBatchStore, openBatchStore } from "../reviews/batch/store.ts"

const bundleFolder = process.argv[2]
if (!bundleFolder) throw new Error("Expected the built application's directory")
const webFolder = pathToFileURL(bundleFolder + "/")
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
    const staticResponse = yield* loadStatic(webFolder, undefined, "")
    const services = yield* Effect.context<
      FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
    >()
    const clock = yield* TestClock.make()
    yield* clock.setTime(initialTime)
    const live = yield* Layer.build(Layer.mergeAll(LiveEvents.layer, Arrival.layer))
    const application = deskRoutes(api).pipe(
      Layer.provide([mediaHandlers(dataFolder), queryHandlers, eventHandlers, postCommitHandlers, submissionHandlers(dataFolder, Effect.succeed("desk"))]),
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
    const htmlApplication = htmlRoutes(transportSettings, dataFolder, new URL(origin)).pipe(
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

    routing.handler = routeFixture(clock, web, html, staticResponse)
    yield* Effect.sync(() => { console.log(JSON.stringify({ url: origin })) })
    return yield* Effect.promise(() => termination.promise)
  })
  const folder = process.argv[3]
  await Effect.runPromise(folder ? openBatchStore(folder, serve(folder)) : inBatchStore(serve))
} finally {
  process.off("SIGTERM", terminate)
  process.off("SIGINT", terminate)
}
