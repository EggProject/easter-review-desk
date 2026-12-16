import { BunHttpServer } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { htmlRoutes } from "../../src/http/html/routes.ts"
import { intakeServer } from "../reviews/intake/http.ts"
import { inIntakeStore } from "../reviews/intake/store.ts"

export const withHtmlListeners = <A, E, R>(
  use: (folder: string, desk: string, html: string) => Effect.Effect<A, E, R>,
) => inIntakeStore((folder) =>
  HttpServer.addressFormattedWith((desk) =>
    HttpServer.addressFormattedWith((html) => use(folder, desk, html)).pipe(
      Effect.provide(HttpRouter.serve(htmlRoutes(folder, new URL(desk)), {
        disableListenLog: true,
        disableLogger: true,
      }).pipe(Layer.provideMerge(htmlListener))),
    ),
  ).pipe(Effect.provide(intakeServer)))

const htmlListener = BunHttpServer.layer({ hostname: "127.0.0.1", port: 0, gracefulShutdownTimeout: 0 })
