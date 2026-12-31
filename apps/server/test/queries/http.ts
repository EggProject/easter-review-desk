import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { queryApi, queryRequests } from "@easter-review-desk/test-fixtures/server/queries/http"
import { config as settings, fixtureLogs } from "../../src/config.ts"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { finishBatchHandler, setFrameResultHandler } from "../../src/http/batch/handlers.ts"
import { deskRoutes } from "../../src/http/desk-routes.ts"
import { getArrivalOutcomeHandler, reportArrivalHandler } from "@easter-review-desk/event-delivery/event-delivery"
import { uploadHandler } from "../../src/http/intake/upload.ts"
import { commentHandler } from "../../src/http/lifecycle/comment.ts"
import { decideHandler } from "../../src/http/lifecycle/decide.ts"
import { withdrawHandler } from "../../src/http/lifecycle/withdraw.ts"
import { deleteMarkHandler } from "../../src/http/marks/delete.ts"
import { editMarkHandler } from "../../src/http/marks/edit.ts"
import { saveAnnotationHandler } from "../../src/http/marks/annotation.ts"
import { saveMarkHandler } from "../../src/http/marks/save.ts"
import { mediaHandlers } from "../../src/http/media/handler.ts"
import { deskSnapshotHandler } from "../../src/http/queries/desk-snapshot.ts"
import { reviewSnapshotHandler } from "../../src/http/queries/review.ts"
import { queryHandlers } from "../../src/http/queries/search-and-list.ts"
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
