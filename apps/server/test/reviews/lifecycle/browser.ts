import { serveLifecycle } from "@easter-review-desk/test-fixtures/server/reviews/lifecycle/serve"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { runMain } from "../../../src/runtime/run-main.ts"
import { config as settings, fixtureLogs } from "../../../src/settings.ts"
import { ReviewParams } from "@easter-review-desk/http-contract/reviews/requests"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunHttpServer } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import { readLifecycle, readWaiting } from "@easter-review-desk/review-operations/review-operations"
import { prepare, seedRound, seedWithdrawal, withStore } from "./fixtures.ts"
import { lifecycleRoutes } from "./http.ts"

const state = HttpRouter.add("GET", "/fixture/state/:reviewId", Effect.gen(function* () {
  const { reviewId } = yield* HttpRouter.schemaPathParams(ReviewParams)
  const lifecycle = yield* readLifecycle(reviewId)
  return yield* HttpServerResponse.json(lifecycle)
}).pipe(Effect.catchTag("MissingReview", () => Effect.succeed(HttpServerResponse.empty({ status: 404 })))))

const waiting = HttpRouter.add("GET", "/fixture/waiting", readWaiting.pipe(Effect.flatMap(HttpServerResponse.json)))

const server = HttpRouter.serve(Layer.mergeAll(lifecycleRoutes, state, waiting), {
  disableListenLog: settings.tests.disableListenLog,
  disableLogger: settings.tests.disableLogger,
}).pipe(Layer.provide(fixtureLogs), Layer.provideMerge(BunHttpServer.layer({ hostname: kit.fixtures.host, port: kit.fixtures.port, gracefulShutdownTimeout: settings.tests.shutdownMs })))

runMain(Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  yield* withStore(folder, Effect.gen(function* () {
    yield* prepare
    return yield* serveLifecycle(seedRound, seedWithdrawal).pipe(Effect.provide(server))
  }))
})))
