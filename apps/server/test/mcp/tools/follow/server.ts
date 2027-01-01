import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { config } from "../../../../src/settings.ts"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { MediaGroup } from "@easter-review-desk/http-contract/media/group"
import { QueriesGroup } from "@easter-review-desk/http-contract/queries/group"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { Clock, Context, DateTime, Effect, FileSystem, Layer } from "effect"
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
import { mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { reviewSnapshotHandler } from "@easter-review-desk/hyper-transport/http/queries/review"
import { queryHandlers } from "@easter-review-desk/hyper-transport/http/queries/search-and-list"
import { tasksRoutes } from "@easter-review-desk/hyper-transport/http/tasks/handlers"
import { ImageService } from "@easter-review-desk/review-operations/images"
import type { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { migrations } from "../../../../src/runtime/store.ts"
import { services } from "../../../../src/runtime/services.ts"
import { migrate, storeLayer } from "@easter-review-desk/storage/storage"
import { testDatabase } from "../../../runtime/postgres.ts"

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
  const sql = yield* SqlClient.SqlClient
  for (const id of ids) yield* sql`INSERT INTO review_identity (id) VALUES (${id})`

  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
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

export const runServer = (folder: string, ids: readonly string[]) =>
  migrate(migrations).pipe(
    Effect.andThen(serve(folder, ids)),
    Effect.provide(Layer.merge(ImageService.layer, MediaFinalizer.layer).pipe(
      Layer.provideMerge(services(folder, storeLayer(folder, testDatabase(folder)))),
    )),
    Effect.scoped,
  )
