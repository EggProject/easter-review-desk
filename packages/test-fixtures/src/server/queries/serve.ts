import { config } from "@easter-review-desk/browser-harness/config"
import { Effect } from "effect"
import { announce } from "../serve.ts"

export function serveQueries(fetch: (request: Request) => Response | Promise<Response>, idleTimeout?: number) {
  return Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: config.fixtures.host, port: config.fixtures.port, fetch,
      ...(idleTimeout === undefined ? {} : { idleTimeout }),
    })),
    running => Effect.promise(() => running.stop(true)),
  ).pipe(Effect.flatMap(server => announce({ url: server.url.origin })))
}
