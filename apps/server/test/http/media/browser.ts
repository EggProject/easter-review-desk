import { serveMedia } from "@easter-review-desk/test-fixtures/server/http/media/serve"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { runMain } from "../../../src/runtime/run-main.ts"
import { config as settings, fixtureLogs, storageLayer } from "../../../src/settings.ts"
import { BunFileSystem, BunHttpServer } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { Effect, Layer } from "effect"
import { HttpRouter } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { MediaApi, mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { makeFixtures } from "./fixtures.ts"

const program = Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const fixture = yield* makeFixtures(folder)
  const routes = HttpApiBuilder.layer(MediaApi).pipe(Layer.provideMerge(mediaHandlers(folder)))
  const server = HttpRouter.serve(routes, { disableLogger: settings.tests.disableLogger, disableListenLog: settings.tests.disableListenLog }).pipe(
    Layer.provide(fixtureLogs),
    Layer.provideMerge(BunHttpServer.layer({ hostname: kit.fixtures.host, port: kit.fixtures.port, gracefulShutdownTimeout: settings.tests.shutdownMs })),
    Layer.provideMerge(BunFileSystem.layer),
    Layer.provideMerge(storageLayer),
  )
  return yield* serveMedia(fixture).pipe(Effect.provide(server))
}))

runMain(program)
