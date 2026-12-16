import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { ReviewParams } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { BunHttpServer } from "@effect/platform-bun"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { finishBatchHandler, setFrameResultHandler } from "../../../src/http/batch/handlers.ts"
import { deskRoutes } from "../../../src/http/desk-routes.ts"
import { uploadHandler } from "../../../src/http/intake/upload.ts"
import { commentHandler } from "../../../src/http/lifecycle/comment.ts"
import { decideHandler } from "../../../src/http/lifecycle/decide.ts"
import { withdrawHandler } from "../../../src/http/lifecycle/withdraw.ts"
import { deleteMarkHandler } from "../../../src/http/marks/delete.ts"
import { editMarkHandler } from "../../../src/http/marks/edit.ts"
import { saveAnnotationHandler } from "../../../src/http/marks/annotation.ts"
import { saveMarkHandler } from "../../../src/http/marks/save.ts"
import { MediaApi, mediaHandlers } from "../../../src/http/media/handler.ts"
import { ImageService } from "../../../src/media/images/service.ts"
import { IntakeDelivery } from "../../../src/reviews/intake/delivery.ts"
import { IntakeFolder } from "../../../src/reviews/intake/save.ts"
import { MediaFinalizer } from "../../../src/storage/media.ts"
import { readFixtureState } from "./state.ts"

const api = HttpApi.make("review-desk").add(ReviewsGroup)
const handlers = HttpApiBuilder.group(api, "reviews", (group) => group
  .handle("upload", uploadHandler)
  .handle("decide", decideHandler)
  .handle("comment", commentHandler)
  .handle("withdraw", withdrawHandler)
  .handle("saveMark", saveMarkHandler)
  .handleRaw("saveAnnotation", saveAnnotationHandler)
  .handle("editMark", editMarkHandler)
  .handle("deleteMark", deleteMarkHandler)
  .handle("snapshot", () => Effect.die("Unexpected snapshot call"))
  .handle("setFrameResult", setFrameResultHandler)
  .handle("finishBatch", finishBatchHandler))

const state = HttpRouter.add("GET", "/fixture/state/:reviewId", Effect.gen(function* () {
  const { reviewId } = yield* HttpRouter.schemaPathParams(ReviewParams)
  return yield* HttpServerResponse.json(yield* readFixtureState(reviewId))
}).pipe(Effect.catchTags({
  MissingReview: () => Effect.succeed(HttpServerResponse.empty({ status: 404 })),
  BatchRefusal: () => Effect.succeed(HttpServerResponse.empty({ status: 409 })),
})))

const routes = (folder: string) => Layer.mergeAll(
  state,
  deskRoutes(api).pipe(Layer.provide(handlers)),
  HttpApiBuilder.layer(MediaApi).pipe(Layer.provide(mediaHandlers(folder))),
)

export const webBatch = Effect.fnUntraced(function* (folder: string) {
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | IntakeDelivery | ImageService | MediaFinalizer
  >()
  const requestContext = Context.make(Clock.Clock, yield* Clock.Clock)
  const application = routes(folder).pipe(
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(services))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application, { disableLogger: true })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return (path: string, init?: RequestInit) =>
    Effect.promise(() => web.handler(new Request(new URL(path, "http://localhost").href, init), requestContext))
})

export const batchServer = (folder: string) => HttpRouter.serve(routes(folder), {
  disableListenLog: true,
  disableLogger: true,
}).pipe(Layer.provideMerge(BunHttpServer.layer({ hostname: "127.0.0.1", port: 0, gracefulShutdownTimeout: 0 })))
