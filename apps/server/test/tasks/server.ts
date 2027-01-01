import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { config as settings, fixtureLogs } from "../../src/settings.ts"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { FollowResponse } from "@easter-review-desk/http-contract/tasks/tasks"
import { Clock, Context, DateTime, Effect, FileSystem, Layer, Schema } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { finishBatchHandler, setFrameResultHandler } from "@easter-review-desk/hyper-transport/http/batch/handlers"
import { deskRoutes } from "@easter-review-desk/hyper-transport/http/desk-routes"
import { uploadHandler } from "@easter-review-desk/hyper-transport/http/intake/upload"
import { commentHandler } from "@easter-review-desk/hyper-transport/http/lifecycle/comment"
import { decideHandler } from "@easter-review-desk/hyper-transport/http/lifecycle/decide"
import { withdrawHandler } from "@easter-review-desk/hyper-transport/http/lifecycle/withdraw"
import { deleteMarkHandler } from "@easter-review-desk/hyper-transport/http/marks/delete"
import { editMarkHandler } from "@easter-review-desk/hyper-transport/http/marks/edit"
import { saveAnnotationHandler } from "@easter-review-desk/hyper-transport/http/marks/annotation"
import { saveMarkHandler } from "@easter-review-desk/hyper-transport/http/marks/save"
import { reviewSnapshotHandler } from "@easter-review-desk/hyper-transport/http/queries/review"
import { tasksRoutes } from "@easter-review-desk/hyper-transport/http/tasks/handlers"
import type { ImageService } from "@easter-review-desk/review-operations/images"
import type { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import type { MediaFinalizer } from "@easter-review-desk/storage/media"
import { observeCommits } from "../storage/commits.ts"
import { openBatchStore } from "../reviews/batch/store.ts"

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

const serve = Effect.fnUntraced(function* (fixtureId?: string) {
  const sql = yield* SqlClient.SqlClient
  if (fixtureId !== undefined) yield* sql`INSERT INTO review_identity (id) VALUES (${fixtureId}) ON CONFLICT (id) DO NOTHING`

  const committed = yield* observeCommits("follow_task")
  // LISTEN covers subsequent writes. The first request can resume a task saved before this server opened.
  const previous = yield* sql<{ task_id: string }>`SELECT task_id FROM follow_task WHERE status = 'working'`
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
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
            if (committed(result.taskId) === 0 && !previous.some((row) => row.task_id === result.taskId)) {
              return yield* Effect.die(new Error(`Follow returned an uncommitted task: ${result.taskId}`))
            }
            const saved = yield* sql`SELECT task_id FROM follow_task WHERE task_id = ${result.taskId}`
            if (saved.length !== 1) return yield* Effect.die(new Error(`Follow returned a missing task: ${result.taskId}`))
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
) => openBatchStore(folder, Effect.scoped(Effect.flatMap(serve(fixtureId), use)))
