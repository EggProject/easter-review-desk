import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { decide, form, textItem, upload } from "../reviews/intake/requests.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openEventHttp } from "./http.ts"

BunRuntime.runMain(inBatchStore(() => Effect.gen(function* () {
  const web = yield* openEventHttp
  const sql = yield* SqlClient.SqlClient
  yield* sql`INSERT INTO review_identity (id) VALUES ('review-initial'), ('review-checkout')`
  yield* upload(web.request, form({ ...textItem, reviewId: "review-initial" }), "initial review")
  const checkout = yield* upload(web.request, form({
    ...textItem, reviewId: "review-checkout", title: "Checkout copy",
  }), "checkout review")
  yield* decide(web.request, checkout.reviewId, "Clarify the payment step.")
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: web.url })) })
  return yield* Effect.never
})))
