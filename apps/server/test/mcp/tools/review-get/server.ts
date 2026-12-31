import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { config } from "../../../../src/config.ts"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { MediaGroup } from "@easter-review-desk/http-contract/media/group"
import { QueriesGroup } from "@easter-review-desk/http-contract/queries/group"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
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
