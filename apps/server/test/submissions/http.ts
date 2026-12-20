import { config as settings, fixtureLogs } from "../../src/config.ts"
import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { MediaGroup } from "@easter-review-desk-mcp/contract/http/media/group"
import { SubmissionsGroup } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { Arrival } from "../../src/events/arrival.ts"
import { LiveEvents } from "../../src/events/live.ts"
import { deskRoutes } from "../../src/http/desk-routes.ts"
import { eventHandlers } from "../../src/http/events/stream.ts"
import { mediaHandlers } from "../../src/http/media/handler.ts"
import { submissionHandlers } from "../../src/http/submissions/handlers.ts"
import { ImageService } from "../../src/media/images/service.ts"
import { MediaFinalizer } from "../../src/storage/media.ts"

const api = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, SubmissionsGroup)

export const openSubmissionHttp = Effect.fnUntraced(function* (folder: string) {
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | ImageService | MediaFinalizer
  >()
  const live = yield* Layer.build(Layer.mergeAll(LiveEvents.layer, Arrival.layer))
  const clock = yield* Clock.Clock
  const application = deskRoutes(api).pipe(
    Layer.provide([eventHandlers, mediaHandlers(folder), submissionHandlers(folder)]),
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(
      Context.merge(live, Context.add(services, Clock.Clock, clock)),
    ))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return {
    handler: web.handler,
    request: (path: string, init?: RequestInit) =>
      Effect.promise((signal) => web.handler(new Request(new URL(path, "http://localhost").href, { ...init, signal }))),
  }
})
