import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { MediaGroup } from "@easter-review-desk-mcp/contract/http/media/group"
import { QueriesGroup } from "@easter-review-desk-mcp/contract/http/queries/group"
import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { Arrival } from "../../src/events/arrival.ts"
import { LiveEvents } from "../../src/events/live.ts"
import { finishBatchHandler, setFrameResultHandler } from "../../src/http/batch/handlers.ts"
import { deskRoutes } from "../../src/http/desk-routes.ts"
import { getArrivalOutcomeHandler } from "../../src/http/events/outcome.ts"
import { requestRedirectHandler } from "../../src/http/events/redirect.ts"
import { reportArrivalHandler } from "../../src/http/events/report.ts"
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
import { ImageService } from "../../src/media/images/service.ts"
import { IntakeDelivery } from "../../src/reviews/intake/delivery.ts"
import { IntakeFolder } from "../../src/reviews/intake/save.ts"
import { MediaFinalizer } from "../../src/storage/media.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { submissionsMigration } from "../../src/submissions/migrations/submissions.ts"
import { tasksMigration } from "../../src/tasks/migrations/tasks.ts"

const api = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, QueriesGroup, ReviewsGroup)
const routes = (folder: string) => deskRoutes(api).pipe(Layer.provide([
  mediaHandlers(folder),
  queryHandlers,
  HttpApiBuilder.group(api, "events", (group) => group
    .handle("stream", deskSnapshotHandler)
    .handle("reportArrival", reportArrivalHandler)
    .handle("getArrivalOutcome", getArrivalOutcomeHandler)
    .handle("requestRedirect", requestRedirectHandler)),
  HttpApiBuilder.group(api, "reviews", (group) => group
    .handle("snapshot", reviewSnapshotHandler)
    .handle("upload", uploadHandler)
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
  yield* migrate([tasksMigration, submissionsMigration])
  const folder = yield* IntakeFolder
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | IntakeDelivery | ImageService | MediaFinalizer
  >()
  const clock = yield* TestClock.make()
  const application = routes(folder).pipe(
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Arrival.layer, LiveEvents.layer, Layer.succeedContext(
      Context.add(services, Clock.Clock, clock),
    ))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application, { disableLogger: true })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return {
    handler: web.handler,
    request: (path: string, init?: RequestInit, at?: number) => Effect.gen(function* () {
      if (at !== undefined) yield* clock.setTime(at)
      return yield* Effect.promise(() => web.handler(new Request(new URL(path, "http://localhost").href, init)))
    }),
  }
})

export type QueryRequest = Effect.Success<typeof openQueryHttp>["request"]
