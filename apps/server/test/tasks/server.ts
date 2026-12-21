import { config as settings, fixtureLogs } from "../../src/config.ts"
import { config as kit } from "@easter-review-desk/test-kit/config"
import { ReviewsGroup } from "@easter-review-desk/contract/http/reviews/group"
import { FollowResponse } from "@easter-review-desk/contract/http/tasks/tasks"
import { Clock, Context, DateTime, Effect, FileSystem, Layer, Schema } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { finishBatchHandler, setFrameResultHandler } from "../../src/http/batch/handlers.ts"
import { deskRoutes } from "../../src/http/desk-routes.ts"
import { uploadHandler } from "../../src/http/intake/upload.ts"
import { commentHandler } from "../../src/http/lifecycle/comment.ts"
import { decideHandler } from "../../src/http/lifecycle/decide.ts"
import { withdrawHandler } from "../../src/http/lifecycle/withdraw.ts"
import { deleteMarkHandler } from "../../src/http/marks/delete.ts"
import { editMarkHandler } from "../../src/http/marks/edit.ts"
import { saveAnnotationHandler } from "../../src/http/marks/annotation.ts"
import { saveMarkHandler } from "../../src/http/marks/save.ts"
import { reviewSnapshotHandler } from "../../src/http/queries/review.ts"
import { tasksRoutes } from "../../src/http/tasks/handlers.ts"
import type { ImageService } from "../../src/media/images/service.ts"
import type { IntakeFolder } from "../../src/reviews/intake/save.ts"
import type { MediaFinalizer } from "../../src/storage/media.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { submissionsMigration } from "../../src/submissions/migrations/submissions.ts"
import { taskUpdatedAtMigration } from "../../src/tasks/migrations/task-updated-at.ts"
import { tasksMigration } from "../../src/tasks/migrations/tasks.ts"
import { openBatchStore } from "../reviews/batch/store.ts"
import { testDialect } from "../storage/test-store.ts"
import { rows } from "./database.ts"

const reviewsApi = HttpApi.make("review-desk").add(ReviewsGroup)
const routes = Layer.mergeAll(
  tasksRoutes,
  deskRoutes(reviewsApi).pipe(Layer.provide(HttpApiBuilder.group(reviewsApi, "reviews", (group) => group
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
    .handle("finishBatch", finishBatchHandler)))),
)

const decodeFollow = Schema.decodeUnknownSync(FollowResponse)

const serve = Effect.fnUntraced(function* (folder: string, fixtureId?: string) {
  yield* migrate([tasksMigration, submissionsMigration, taskUpdatedAtMigration])
  const sql = yield* SqlClient.SqlClient
  if (fixtureId !== undefined) yield* sql`INSERT INTO review_identity (id) VALUES (${fixtureId}) ON CONFLICT (id) DO NOTHING`

  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer
  >()
  const clock = yield* TestClock.make()
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(routes.pipe(
      Layer.provideMerge(fixtureLogs),
      Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(
        Context.add(services, Clock.Clock, clock),
      ))),
    ), { disableLogger: settings.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: kit.fixtures.host,
      port: kit.fixtures.port,
      fetch: (request) => Effect.runPromise(Effect.gen(function* () {
        const timestamp = Schema.decodeUnknownSync(Schema.String)(request.headers.get("x-test-clock"))
        yield* clock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe(timestamp)))
        const response = yield* Effect.promise(() => web.handler(request))
        if (response.ok && request.method === "POST" && new URL(request.url).pathname === "/api/tasks") {
          const result = decodeFollow(yield* Effect.promise((): Promise<unknown> => response.clone().json()))
          if (result.status === "working") {
            // SQLite supports an independent reader. PGlite has one connection per store.
            const saved = testDialect === "sqlite"
              ? rows(folder, "SELECT task_id FROM follow_task WHERE task_id = ?", result.taskId)
              : yield* sql`SELECT task_id FROM follow_task WHERE task_id = ${result.taskId}`
            if (saved.length !== 1) return yield* Effect.die(new Error(`Follow returned an uncommitted task: ${result.taskId}`))
          }
        }
        return response
      })),
    })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  return server.url.origin
})

export const withTaskServer = <A, E, R>(
  folder: string, fixtureId: string | undefined, use: (origin: string) => Effect.Effect<A, E, R>,
) => openBatchStore(folder, Effect.flatMap(serve(folder, fixtureId), use))
