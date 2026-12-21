import { config as kit } from "@easter-review-desk/test-kit/config"
import { config as settings, fixtureLogs } from "../../../src/config.ts"
import { ReviewsGroup } from "@easter-review-desk/contract/http/reviews/group"
import { ReviewParams } from "@easter-review-desk/contract/http/reviews/requests"
import { BunHttpServer } from "@effect/platform-bun"
import { ByteSize, Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer, HttpServerResponse, Multipart } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { deskRoutes } from "../../../src/http/desk-routes.ts"
import { uploadHandler } from "../../../src/http/intake/upload.ts"
import { commentHandler } from "../../../src/http/lifecycle/comment.ts"
import { decideHandler } from "../../../src/http/lifecycle/decide.ts"
import { withdrawHandler } from "../../../src/http/lifecycle/withdraw.ts"
import { reviewSnapshotHandler } from "../../../src/http/queries/review.ts"
import { ImageService } from "../../../src/media/images/service.ts"
import { IntakeFolder } from "../../../src/reviews/intake/save.ts"
import { marksMigration } from "../../../src/reviews/marks/migrations/marks.ts"
import { migrate, type StoreMigrator } from "../../../src/storage/migrator.ts"
import { MediaFinalizer } from "../../../src/storage/media.ts"
import { readState } from "./state.ts"

const api = HttpApi.make("review-desk").add(ReviewsGroup)
const handlers = HttpApiBuilder.group(api, "reviews", (group) => group
  .handleRaw("upload", uploadHandler)
  .handle("decide", decideHandler)
  .handle("comment", commentHandler)
  .handle("withdraw", withdrawHandler)
  .handle("snapshot", reviewSnapshotHandler)
  .handle("saveMark", () => Effect.die("Unexpected saveMark call"))
  .handle("saveAnnotation", () => Effect.die("Unexpected saveAnnotation call"))
  .handle("editMark", () => Effect.die("Unexpected editMark call"))
  .handle("deleteMark", () => Effect.die("Unexpected deleteMark call"))
  .handle("setFrameResult", () => Effect.die("Unexpected setFrameResult call"))
  .handle("finishBatch", () => Effect.die("Unexpected finishBatch call")))

const state = HttpRouter.add("GET", "/fixture/state/:reviewId", Effect.gen(function* () {
  const { reviewId } = yield* HttpRouter.schemaPathParams(ReviewParams)
  return yield* HttpServerResponse.json(yield* readState(reviewId))
}).pipe(Effect.catchTag("MissingReview", () => Effect.succeed(HttpServerResponse.empty({ status: 404 })))))

const routes = Layer.mergeAll(state, deskRoutes(api).pipe(Layer.provideMerge(handlers))).pipe(
  Layer.provide(Layer.effectDiscard(migrate([{ id: 4, name: "marks", run: marksMigration }]))),
)

export const webIntake = Effect.gen(function* () {
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | StoreMigrator | IntakeFolder | ImageService | MediaFinalizer
  >()
  const requestContext = Context.make(Clock.Clock, yield* Clock.Clock)
  const application = routes.pipe(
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

export const bunDefaultBodyLimit = settings.tests.bunBodyLimit
const raisedBodyLimit = settings.tests.intakeBodyLimit
const multipartLimits = Multipart.limitsServices({
  maxFileSize: ByteSize.bytes(raisedBodyLimit),
  maxTotalSize: ByteSize.bytes(raisedBodyLimit),
})

export const intakeServer = HttpRouter.serve(routes, {
  disableListenLog: settings.tests.disableListenLog,
  disableLogger: settings.tests.disableLogger,
  middleware: (request) => Effect.provideContext(request, multipartLimits),
}).pipe(Layer.provide(fixtureLogs), Layer.provideMerge(BunHttpServer.layer({
  hostname: kit.fixtures.host,
  port: kit.fixtures.port,
  maxRequestBodySize: raisedBodyLimit,
  gracefulShutdownTimeout: settings.tests.shutdownMs,
})))
