import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { queryApi, queryRequests } from "@easter-review-desk/test-fixtures/server/queries/http"
import { config } from "../../../../src/settings.ts"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { deskRoutes } from "@easter-review-desk/hyper-transport/http/desk-routes"
import { postCommitHandlers } from "@easter-review-desk/hyper-transport/http/reviews"
import { eventHandlers } from "@easter-review-desk/event-delivery/event-delivery"
import { mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { queryHandlers } from "@easter-review-desk/hyper-transport/http/queries/search-and-list"
import type { ImageService } from "@easter-review-desk/review-operations/images"
import type { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import type { MediaFinalizer } from "@easter-review-desk/storage/media"

export const openChangesHttp = Effect.fnUntraced(function* (folder: string) {
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
  >()
  const clock = yield* TestClock.make()
  const live = yield* Layer.build(Layer.mergeAll(LiveEvents.layer, Arrival.layer))
  const application = deskRoutes(queryApi).pipe(
    Layer.provide([eventHandlers, postCommitHandlers, queryHandlers, mediaHandlers(folder)]),
    Layer.provideMerge(Layer.mergeAll(
      HttpServer.layerServices,
      Layer.succeedContext(Context.merge(live, Context.add(services, Clock.Clock, clock))),
    )),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application, { disableLogger: config.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return queryRequests(web.handler, clock)
})

export type QueryRequest = Effect.Success<ReturnType<typeof openChangesHttp>>["request"]
