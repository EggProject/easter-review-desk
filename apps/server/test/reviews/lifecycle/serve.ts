import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { runMain } from "../../../src/runtime/run-main.ts"
import { config as settings, fixtureLogs } from "../../../src/config.ts"
import { ReviewParams } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { BunHttpServer } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http"
import { readLifecycle, readWaiting } from "../../../src/reviews/lifecycle/read.ts"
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
    yield* seedRound("review-change")
    yield* seedRound("review-comment")
    yield* seedWithdrawal
    yield* HttpServer.addressFormattedWith((url) => Effect.sync(() => {
      console.log(JSON.stringify({ url }))
    })).pipe(
      Effect.andThen(Effect.never),
      Effect.provide(server),
    )
  }))
})))
