import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { cartSubmission } from "./cart.ts"
import { openSubmissionHttp } from "./http.ts"
import { inSubmissionStore } from "./store.ts"

BunRuntime.runMain(inSubmissionStore((folder) => Effect.gen(function* () {
  const sample = yield* Effect.promise(cartSubmission)
  const { handler } = yield* openSubmissionHttp(folder)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: "127.0.0.1", port: 0, idleTimeout: 0,
      fetch: (request) => new URL(request.url).pathname === "/probe/cart"
        ? Response.json(sample)
        : handler(request),
    })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin })) })
  return yield* Effect.never
})))
