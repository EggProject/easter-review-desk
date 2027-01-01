import { serveSubmissions, uploadCart } from "@easter-review-desk/test-fixtures/server/submissions/serve"
import { runMain } from "../../src/runtime/run-main.ts"
import { config as settings } from "../../src/settings.ts"
import { Effect } from "effect"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { webIntake } from "../reviews/intake/http.ts"
import { cartSubmission } from "./cart.ts"
import { openSubmissionHttp } from "./http.ts"
import { inSubmissionStore } from "./store.ts"

runMain(inSubmissionStore((folder) => Effect.gen(function* () {
  yield* Effect.scoped(Effect.gen(function* () {
    const request = yield* webIntake
    yield* uploadCart(request)
  }).pipe(Effect.provideService(IntakeFolder, folder)))
  const sample = yield* Effect.promise(cartSubmission)
  const { handler } = yield* openSubmissionHttp(folder)
  return yield* serveSubmissions(sample, handler, settings.idleSeconds)
})))
