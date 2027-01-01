import { serveHistory } from "@easter-review-desk/test-fixtures/server/decision-history/serve"
import { config as settings } from "../../src/settings.ts"
import { Effect } from "effect"
import { openQueryHttp } from "../queries/http.ts"
import { openBatchStore } from "../reviews/batch/store.ts"
import { seedBeforeRestart, seedCase } from "./seed.ts"

const fixture = Effect.scoped(Effect.gen(function* () {
  const history = yield* serveHistory(settings.static)
  const { folder, scenario } = history
  if (scenario === "restart") yield* seedBeforeRestart(folder)
  return yield* openBatchStore(folder, Effect.gen(function* () {
    const { request, handler } = yield* openQueryHttp
    const result = yield* seedCase(folder, request, scenario)
    history.ready(handler, result)
    return yield* Effect.never
  }))
}))

const controller = new AbortController()
process.once("SIGTERM", () => { controller.abort() })
process.once("SIGINT", () => { controller.abort() })
try {
  await Effect.runPromise(fixture, { signal: controller.signal })
} catch (error) {
  if (!controller.signal.aborted) throw error
}
