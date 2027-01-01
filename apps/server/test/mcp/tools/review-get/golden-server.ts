import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { SqlClient } from "effect/sql"
import { config } from "../../../../src/settings.ts"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { deskRoutes } from "@easter-review-desk/hyper-transport/http/desk-routes"
import { postCommitHandlers } from "@easter-review-desk/hyper-transport/http/reviews"
import { eventHandlers } from "@easter-review-desk/event-delivery/event-delivery"
import { mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { queryHandlers } from "@easter-review-desk/hyper-transport/http/queries/search-and-list"
import { sessionHandlers } from "@easter-review-desk/hyper-transport/http/sessions/handlers"
import { submissionHandlers } from "@easter-review-desk/hyper-transport/http/submissions/handlers"
import { tasksHandlers } from "@easter-review-desk/hyper-transport/http/tasks/handlers"
import type { ImageService } from "@easter-review-desk/review-operations/images"
import type { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import type { MediaFinalizer } from "@easter-review-desk/storage/media"

// Only the browser notification is external to this fixture.
const arrival = Layer.succeed(Arrival, Arrival.of({
  start: () => Effect.void,
  report: () => Effect.void,
  wait: reviewId => Effect.succeed({ reviewId, notified: true, status: "granted" }),
}))

export const openGoldenServer = Effect.fnUntraced(function* (folder: string) {
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
  >()
  const routes = deskRoutes(ReviewDeskApi).pipe(
    Layer.provide([
      postCommitHandlers, eventHandlers, mediaHandlers(folder), queryHandlers, sessionHandlers,
      submissionHandlers(folder, Effect.succeed("desk")), tasksHandlers,
    ]),
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, LiveEvents.layer, arrival,
      Layer.succeedContext(Context.add(services, Clock.Clock, yield* Clock.Clock)))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: config.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return web.handler
})
