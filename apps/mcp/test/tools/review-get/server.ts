import { config } from "../../../src/config.ts"
import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { MediaGroup } from "@easter-review-desk-mcp/contract/http/media/group"
import { QueriesGroup } from "@easter-review-desk-mcp/contract/http/queries/group"
import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { finishBatchHandler, setFrameResultHandler } from "../../../../server/src/http/batch/handlers.ts"
import { deskRoutes } from "../../../../server/src/http/desk-routes.ts"
import { uploadHandler } from "../../../../server/src/http/intake/upload.ts"
import { commentHandler } from "../../../../server/src/http/lifecycle/comment.ts"
import { decideHandler } from "../../../../server/src/http/lifecycle/decide.ts"
import { withdrawHandler } from "../../../../server/src/http/lifecycle/withdraw.ts"
import { deleteMarkHandler } from "../../../../server/src/http/marks/delete.ts"
import { editMarkHandler } from "../../../../server/src/http/marks/edit.ts"
import { saveAnnotationHandler } from "../../../../server/src/http/marks/annotation.ts"
import { saveMarkHandler } from "../../../../server/src/http/marks/save.ts"
import { mediaHandlers } from "../../../../server/src/http/media/handler.ts"
import { reviewSnapshotHandler } from "../../../../server/src/http/queries/review.ts"
import { queryHandlers } from "../../../../server/src/http/queries/search-and-list.ts"
import { ImageService } from "../../../../server/src/media/images/service.ts"
import { IntakeFolder } from "../../../../server/src/reviews/intake/save.ts"
import { MediaFinalizer } from "../../../../server/src/storage/media.ts"
import { inBatchStore } from "../../../../server/test/reviews/batch/store.ts"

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
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer
  >()
  const routes = deskRoutes(api).pipe(
    Layer.provide([reviews, queryHandlers, mediaHandlers(folder)]),
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(services))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: config.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: kit.fixtures.host, port: kit.fixtures.port, fetch: (request) => web.handler(request) })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  const request = (path: string, init?: RequestInit) =>
    Effect.promise(() => fetch(new URL(path, server.url), { ...init, redirect: config.redirect }))
  return { address: server.url.origin, request, folder }
})

export type RequestFixture = Effect.Success<ReturnType<typeof openServer>>["request"]

export const withServer = <A, E, R>(use: (fixture: Effect.Success<ReturnType<typeof openServer>>) => Effect.Effect<A, E, R>) =>
  inBatchStore((folder) => Effect.flatMap(openServer(folder), use))
