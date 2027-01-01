import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { config as settings, fixtureLogs } from "../../src/settings.ts"
import { EventsGroup } from "@easter-review-desk/http-contract/events/group"
import { MediaGroup } from "@easter-review-desk/http-contract/media/group"
import { SubmissionsGroup } from "@easter-review-desk/http-contract/submissions/group"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { deskRoutes } from "@easter-review-desk/hyper-transport/http/desk-routes"
import { eventHandlers } from "@easter-review-desk/event-delivery/event-delivery"
import { mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { submissionHandlers } from "@easter-review-desk/hyper-transport/http/submissions/handlers"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { MediaFinalizer } from "@easter-review-desk/storage/media"

const api = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, SubmissionsGroup)

export const openSubmissionHttp = Effect.fnUntraced(function* (folder: string) {
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | ImageService | MediaFinalizer | StorageSettings
  >()
  const live = yield* Layer.build(Layer.mergeAll(LiveEvents.layer, Arrival.layer))
  const clock = yield* Clock.Clock
  const application = deskRoutes(api).pipe(
    Layer.provide([eventHandlers, mediaHandlers(folder), submissionHandlers(folder, Effect.succeed("desk"))]),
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
