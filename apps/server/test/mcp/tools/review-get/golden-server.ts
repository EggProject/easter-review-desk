import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { SqlClient } from "effect/sql"
import { config } from "../../../../src/config.ts"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { deskRoutes } from "../../../../src/http/desk-routes.ts"
import { postCommitHandlers } from "../../../../src/http/reviews.ts"
import { eventHandlers } from "@easter-review-desk/event-delivery/event-delivery"
import { mediaHandlers } from "../../../../src/http/media/handler.ts"
import { queryHandlers } from "../../../../src/http/queries/search-and-list.ts"
import { sessionHandlers } from "../../../../src/http/sessions/handlers.ts"
import { submissionHandlers } from "../../../../src/http/submissions/handlers.ts"
import { tasksHandlers } from "../../../../src/http/tasks/handlers.ts"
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
