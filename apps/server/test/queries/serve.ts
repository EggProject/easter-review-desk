import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { runMain } from "../../src/runtime/run-main.ts"
import { Effect } from "effect"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openQueryHttp } from "./http.ts"
import { seedDesk } from "./seed.ts"

runMain(inBatchStore(() => Effect.gen(function* () {
  const web = yield* openQueryHttp
  yield* seedDesk(web.request)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: kit.fixtures.host, port: kit.fixtures.port, fetch: (request) => web.handler(request) })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin })) })
  return yield* Effect.never
})))
