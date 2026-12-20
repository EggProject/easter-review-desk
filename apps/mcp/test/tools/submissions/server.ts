import { config } from "../../../src/config.ts"
import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { Effect } from "effect"
import { openSubmissionHttp } from "../../../../server/test/submissions/http.ts"
import { openSubmissionStore } from "../../../../server/test/submissions/store.ts"
import { seedSubmissions } from "./seed.ts"

export function withSubmissionServer<A, E, R>(
  folder: string,
  seed: "controls" | "unassigned" | undefined,
  use: (address: string, fixtures: Effect.Success<ReturnType<typeof seedSubmissions>>) => Effect.Effect<A, E, R>,
) {
  return openSubmissionStore(folder, Effect.gen(function* () {
    const fixtures = seed === undefined ? [] : yield* seedSubmissions(folder, seed === "controls")
    const { handler } = yield* openSubmissionHttp(folder)
    const server = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.serve({ hostname: kit.fixtures.host, port: kit.fixtures.port, idleTimeout: config.idleTimeoutSeconds, fetch: (request) => handler(request) })),
      (running) => Effect.promise(() => running.stop(true)),
    )
    return yield* use(server.url.origin, fixtures)
  }))
}
