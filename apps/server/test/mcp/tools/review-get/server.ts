import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { config } from "../../../../src/settings.ts"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { MediaGroup } from "@easter-review-desk/http-contract/media/group"
import { QueriesGroup } from "@easter-review-desk/http-contract/queries/group"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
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
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { inBatchStore } from "../../../reviews/batch/store.ts"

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

const openServer = Effect.fnUntraced(function* (folder: string) {
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
  >()
  const routes = deskRoutes(api).pipe(
    Layer.provide([reviews, queryHandlers, mediaHandlers(folder)]),
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(services))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: config.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: kit.fixtures.host, port: kit.fixtures.port, fetch: (request) => web.handler(request) })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  const request = (path: string, init?: RequestInit) =>
    Effect.promise(() => fetch(new URL(path, server.url), { ...init, redirect: "error" }))
  return { address: server.url.origin, request, folder }
})

export type RequestFixture = Effect.Success<ReturnType<typeof openServer>>["request"]

export const withServer = <A, E, R>(use: (fixture: Effect.Success<ReturnType<typeof openServer>>) => Effect.Effect<A, E, R>) =>
  inBatchStore((folder) => Effect.flatMap(openServer(folder), use))
