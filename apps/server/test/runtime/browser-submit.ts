import { observeSubmissions } from "@easter-review-desk/test-fixtures/server/runtime/live-submit"
import { runMain } from "../../src/runtime/run-main.ts"
import { Effect } from "effect"
import { runServerCommand } from "../../src/runtime/config.ts"
import { serve } from "../../src/runtime/serve.ts"
import { cartSubmission } from "../submissions/cart.ts"

runMain(runServerCommand(Bun.argv.slice(2), (config) => Effect.gen(function* () {
  const observe = yield* observeSubmissions(config.dataFolder, cartSubmission)
  return yield* serve(config, observe)
})))
