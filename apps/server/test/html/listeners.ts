import { config as transportSettings, config as settings, fixtureLogs } from "../../src/settings.ts"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { BunHttpServer } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { htmlRoutes } from "@easter-review-desk/hyper-transport/http/html/routes"
import { intakeServer } from "../reviews/intake/http.ts"
import { inIntakeStore } from "../reviews/intake/store.ts"

export const withHtmlListeners = <A, E, R>(
  use: (folder: string, desk: string, html: string) => Effect.Effect<A, E, R>,
) => inIntakeStore((folder) =>
  HttpServer.addressFormattedWith((desk) =>
    HttpServer.addressFormattedWith((html) => use(folder, desk, html)).pipe(
      Effect.provide(HttpRouter.serve(htmlRoutes(transportSettings, folder, new URL(desk)), {
        disableListenLog: settings.tests.disableListenLog,
        disableLogger: settings.tests.disableLogger,
      }).pipe(Layer.provide(fixtureLogs), Layer.provideMerge(htmlListener))),
    ),
  ).pipe(Effect.provide(intakeServer)))

// The second listener must always bind a distinct ephemeral port.
const htmlListener = BunHttpServer.layer({ hostname: kit.fixtures.host, port: 0, gracefulShutdownTimeout: settings.tests.shutdownMs })
