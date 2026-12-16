import { BunFileSystem, BunHttpServer, BunRuntime } from "@effect/platform-bun"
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
  const server = HttpRouter.serve(routes, { disableLogger: true, disableListenLog: true }).pipe(
    Layer.provideMerge(BunHttpServer.layer({ hostname: "127.0.0.1", port: 0, gracefulShutdownTimeout: 0 })),
    Layer.provideMerge(BunFileSystem.layer),
  )
  const context = yield* Layer.build(server)
  const address = Context.get(context, HttpServer.HttpServer).address
  console.log(JSON.stringify({ url: HttpServer.formatAddress(address), png: fixture.png.key, video: fixture.video.key }))
  return yield* Effect.never
}))

BunRuntime.runMain(program)
