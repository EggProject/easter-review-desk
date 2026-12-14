import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openQueryHttp } from "./http.ts"
import { seedDesk } from "./seed.ts"

BunRuntime.runMain(inBatchStore(() => Effect.gen(function* () {
  const web = yield* openQueryHttp
  yield* seedDesk(web.request)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) => web.handler(request) })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin })) })
  return yield* Effect.never
})))
