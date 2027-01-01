import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { config as settings, fixtureLogs } from "../../../src/settings.ts"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { ReviewParams } from "@easter-review-desk/http-contract/reviews/requests"
import { BunHttpServer } from "@effect/platform-bun"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http"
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
import { MediaApi, mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { readFixtureState } from "./state.ts"

const api = HttpApi.make("review-desk").add(ReviewsGroup)
const handlers = HttpApiBuilder.group(api, "reviews", (group) => group
  .handleRaw("upload", uploadHandler)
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
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
  >()
  const requestContext = Context.make(Clock.Clock, yield* Clock.Clock)
  const application = routes(folder).pipe(
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(services))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return (path: string, init?: RequestInit) =>
    Effect.promise(() => web.handler(new Request(new URL(path, "http://localhost").href, init), requestContext))
})

export const batchServer = (folder: string) => HttpRouter.serve(routes(folder), {
  disableListenLog: settings.tests.disableListenLog,
  disableLogger: settings.tests.disableLogger,
}).pipe(Layer.provide(fixtureLogs), Layer.provideMerge(BunHttpServer.layer({ hostname: kit.fixtures.host, port: kit.fixtures.port, gracefulShutdownTimeout: settings.tests.shutdownMs })))
