import { decodeSession, sessionProbe } from "@easter-review-desk/test-fixtures/server/sessions/serve"
import { announce } from "@easter-review-desk/test-fixtures/server/serve"
import { runMain } from "../../src/runtime/run-main.ts"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { Effect } from "effect"
import { cartSubmission } from "../submissions/cart.ts"
import { openSessionHttp, openSessionStore } from "./http.ts"
import { seedReview } from "./reviews.ts"
import { workers, announceWorker } from "./workers.ts"

runMain(Effect.scoped(Effect.flatMap(tempFolder, (folder) =>
  openSessionStore(folder, Effect.gen(function* () {
    const sample = yield* Effect.promise(cartSubmission)
    const { server, announcements, reviews: reviewHttp } = yield* openSessionHttp(folder, sessionProbe(sample, announceWorker))
    const reviews = yield* Effect.forEach(workers, (id, index) => Effect.gen(function* () {
      yield* Effect.promise(() => announceWorker(server.url, id))
      const announced = decodeSession(announcements[index])
      if (announced.id !== id) return yield* Effect.die(`Unexpected session ID: ${announced.id}`)
      return yield* seedReview(reviewHttp, announced.id)
    }))
    return yield* announce({ url: server.url.origin, reviews, announcements })
  })))))
