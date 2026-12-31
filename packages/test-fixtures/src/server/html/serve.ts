import { bundlePath } from "@easter-review-desk/frame-messages/frame-messages"
import { Effect } from "effect"
import { textItem, form, upload } from "../reviews/intake/requests.ts"
import { announce } from "../serve.ts"

export function serveHtml<E, R>(
  desk: string,
  html: string,
  uploadBundle: (probeReviewId: string) => Effect.Effect<{ reviewId: string, round: number }, E, R>,
) {
  return Effect.gen(function* () {
    const target = yield* upload(
      (path, init) => Effect.promise(() => fetch(new URL(path, desk), init)),
      form(textItem),
      "Desk isolation fixture",
    )
    const bundle = yield* uploadBundle(target.reviewId)
    const entry = new URL(bundlePath(bundle.reviewId, bundle.round, "index.html"), html).href
    return yield* announce({ desk, entry, targetId: target.reviewId, targetData: textItem })
  })
}
