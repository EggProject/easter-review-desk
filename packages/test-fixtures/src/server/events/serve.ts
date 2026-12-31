import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { decide, form, textItem, upload } from "../reviews/intake/requests.ts"
import { announce } from "../serve.ts"

export const serveEvents = Effect.fnUntraced(function* (web: {
  readonly request: Parameters<typeof upload>[0]
  readonly url: string
}) {
  const sql = yield* SqlClient.SqlClient
  yield* sql`INSERT INTO review_identity (id) VALUES ('review-initial'), ('review-checkout')`
  yield* upload(web.request, form({ ...textItem, reviewId: "review-initial" }), "initial review")
  const checkout = yield* upload(web.request, form({
    ...textItem, reviewId: "review-checkout", title: "Checkout copy",
  }), "checkout review")
  yield* decide(web.request, checkout.reviewId, "Clarify the payment step.")
  return yield* announce({ url: web.url })
})
