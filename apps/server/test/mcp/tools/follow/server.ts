import { config } from "../../../../src/config.ts"
import { config as kit } from "@easter-review-desk/test-kit/config"
import { MediaGroup } from "@easter-review-desk/contract/http/media/group"
import { QueriesGroup } from "@easter-review-desk/contract/http/queries/group"
import { ReviewsGroup } from "@easter-review-desk/contract/http/reviews/group"
import { Clock, Context, DateTime, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { finishBatchHandler, setFrameResultHandler } from "../../../../src/http/batch/handlers.ts"
import { deskRoutes } from "../../../../src/http/desk-routes.ts"
import { uploadHandler } from "../../../../src/http/intake/upload.ts"
import { commentHandler } from "../../../../src/http/lifecycle/comment.ts"
import { decideHandler } from "../../../../src/http/lifecycle/decide.ts"
import { withdrawHandler } from "../../../../src/http/lifecycle/withdraw.ts"
import { deleteMarkHandler } from "../../../../src/http/marks/delete.ts"
import { editMarkHandler } from "../../../../src/http/marks/edit.ts"
import { saveAnnotationHandler } from "../../../../src/http/marks/annotation.ts"
import { saveMarkHandler } from "../../../../src/http/marks/save.ts"
import { mediaHandlers } from "../../../../src/http/media/handler.ts"
import { reviewSnapshotHandler } from "../../../../src/http/queries/review.ts"
import { queryHandlers } from "../../../../src/http/queries/search-and-list.ts"
import { tasksRoutes } from "../../../../src/http/tasks/handlers.ts"
import type { ImageService } from "../../../../src/media/images/service.ts"
import type { IntakeFolder } from "../../../../src/reviews/intake/save.ts"
import type { MediaFinalizer } from "../../../../src/storage/media.ts"
import { migrate } from "../../../../src/storage/migrator.ts"
import { submissionsMigration } from "../../../../src/submissions/migrations/submissions.ts"
import { taskUpdatedAtMigration } from "../../../../src/tasks/migrations/task-updated-at.ts"
import { tasksMigration } from "../../../../src/tasks/migrations/tasks.ts"
import { openBatchStore } from "../../../reviews/batch/store.ts"

const api = HttpApi.make("review-desk").add(QueriesGroup, ReviewsGroup, MediaGroup)
const reviews = HttpApiBuilder.group(api, "reviews", (group) => group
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
  .handle("finishBatch", finishBatchHandler))

const serve = Effect.fnUntraced(function* (folder: string, ids: readonly string[]) {
  yield* migrate([tasksMigration, submissionsMigration, taskUpdatedAtMigration])
  const sql = yield* SqlClient.SqlClient
  for (const id of ids) yield* sql`INSERT INTO review_identity (id) VALUES (${id})`

  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer
  >()
  const clock = yield* TestClock.make()
  const routes = Layer.mergeAll(tasksRoutes, deskRoutes(api).pipe(
    Layer.provide([reviews, queryHandlers, mediaHandlers(folder)]),
  )).pipe(Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices,
    Layer.succeedContext(Context.add(services, Clock.Clock, clock)))))
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: config.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  const server = yield* Effect.acquireRelease(Effect.sync(() => Bun.serve({
    hostname: kit.fixtures.host,
    port: kit.fixtures.port,
    fetch: async (request) => {
      const timestamp = request.headers.get("x-test-clock")
      if (timestamp !== null) await Effect.runPromise(clock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe(timestamp))))
      return web.handler(request)
    },
  })), (running) => Effect.promise(() => running.stop(true)))
  console.log(server.url.origin)
  return yield* Effect.never
})

export const runServer = (folder: string, ids: readonly string[]) => openBatchStore(folder, serve(folder, ids))
