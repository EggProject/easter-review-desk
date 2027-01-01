import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { queryApi, queryRequests } from "@easter-review-desk/test-fixtures/server/queries/http"
import { config as settings, fixtureLogs } from "../../src/settings.ts"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { finishBatchHandler, setFrameResultHandler } from "@easter-review-desk/hyper-transport/http/batch/handlers"
import { deskRoutes } from "@easter-review-desk/hyper-transport/http/desk-routes"
import { getArrivalOutcomeHandler, reportArrivalHandler } from "@easter-review-desk/event-delivery/event-delivery"
import { uploadHandler } from "@easter-review-desk/hyper-transport/http/intake/upload"
import { commentHandler } from "@easter-review-desk/hyper-transport/http/lifecycle/comment"
import { decideHandler } from "@easter-review-desk/hyper-transport/http/lifecycle/decide"
import { withdrawHandler } from "@easter-review-desk/hyper-transport/http/lifecycle/withdraw"
import { deleteMarkHandler } from "@easter-review-desk/hyper-transport/http/marks/delete"
import { editMarkHandler } from "@easter-review-desk/hyper-transport/http/marks/edit"
import { saveAnnotationHandler } from "@easter-review-desk/hyper-transport/http/marks/annotation"
import { saveMarkHandler } from "@easter-review-desk/hyper-transport/http/marks/save"
import { mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { deskSnapshotHandler } from "@easter-review-desk/hyper-transport/http/queries/desk-snapshot"
import { reviewSnapshotHandler } from "@easter-review-desk/hyper-transport/http/queries/review"
import { queryHandlers } from "@easter-review-desk/hyper-transport/http/queries/search-and-list"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { MediaFinalizer } from "@easter-review-desk/storage/media"

const routes = (folder: string) => deskRoutes(queryApi).pipe(Layer.provide([
  mediaHandlers(folder),
  queryHandlers,
  HttpApiBuilder.group(queryApi, "events", (group) => group
    .handle("stream", deskSnapshotHandler)
    .handle("reportArrival", reportArrivalHandler)
    .handle("getArrivalOutcome", getArrivalOutcomeHandler)),
  HttpApiBuilder.group(queryApi, "reviews", (group) => group
    .handle("snapshot", reviewSnapshotHandler)
    .handleRaw("upload", uploadHandler)
    .handle("decide", decideHandler)
    .handle("comment", commentHandler)
    .handle("withdraw", withdrawHandler)
    .handle("saveMark", saveMarkHandler)
    .handleRaw("saveAnnotation", saveAnnotationHandler)
    .handle("editMark", editMarkHandler)
    .handle("deleteMark", deleteMarkHandler)
    .handle("setFrameResult", setFrameResultHandler)
    .handle("finishBatch", finishBatchHandler)),
]))

export const openQueryHttp = Effect.gen(function* () {
  const folder = yield* IntakeFolder
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
  >()
  const clock = yield* TestClock.make()
  const application = routes(folder).pipe(
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Arrival.layer, LiveEvents.layer, Layer.succeedContext(
      Context.add(services, Clock.Clock, clock),
    ))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return queryRequests(web.handler, clock)
})

export type QueryRequest = Effect.Success<typeof openQueryHttp>["request"]
