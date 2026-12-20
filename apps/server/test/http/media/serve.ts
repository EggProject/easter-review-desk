import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { runMain } from "../../../src/runtime/run-main.ts"
import { config as settings, fixtureLogs } from "../../../src/config.ts"
import { BunFileSystem, BunHttpServer } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { Context, Effect, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { MediaApi, mediaHandlers } from "../../../src/http/media/handler.ts"
import { makeFixtures } from "./fixtures.ts"

const program = Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const fixture = yield* makeFixtures(folder)
  const routes = HttpApiBuilder.layer(MediaApi).pipe(Layer.provideMerge(mediaHandlers(folder)))
  const server = HttpRouter.serve(routes, { disableLogger: settings.tests.disableLogger, disableListenLog: settings.tests.disableListenLog }).pipe(
    Layer.provide(fixtureLogs),
    Layer.provideMerge(BunHttpServer.layer({ hostname: kit.fixtures.host, port: kit.fixtures.port, gracefulShutdownTimeout: settings.tests.shutdownMs })),
    Layer.provideMerge(BunFileSystem.layer),
  )
  const context = yield* Layer.build(server)
  const address = Context.get(context, HttpServer.HttpServer).address
  console.log(JSON.stringify({ url: HttpServer.formatAddress(address), png: fixture.png.key, video: fixture.video.key }))
  return yield* Effect.never
}))

runMain(program)
