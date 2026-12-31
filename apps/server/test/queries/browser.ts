import { serveQueries } from "@easter-review-desk/test-fixtures/server/queries/serve"
import { runMain } from "../../src/runtime/run-main.ts"
import { Effect } from "effect"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openQueryHttp } from "./http.ts"
import { seedDesk } from "./seed.ts"

runMain(inBatchStore(() => Effect.gen(function* () {
  const web = yield* openQueryHttp
  yield* seedDesk(web.request)
  return yield* serveQueries(request => web.handler(request))
})))
