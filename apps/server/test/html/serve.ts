import { runMain } from "../../src/runtime/run-main.ts"
import { bundlePath } from "@easter-review-desk/frame-messages/frame-messages"
import { Effect } from "effect"
import { textItem, form, upload } from "../reviews/intake/requests.ts"
import { uploadBundle } from "./bundle.ts"
import { withHtmlListeners } from "./listeners.ts"

runMain(withHtmlListeners((folder, desk, html) => Effect.gen(function* () {
  const target = yield* upload(
    (path, init) => Effect.promise(() => fetch(new URL(path, desk), init)),
    form(textItem),
    "Desk isolation fixture",
  )
  const bundle = yield* uploadBundle(folder, desk, { probeReviewId: target.reviewId })
  const entry = new URL(bundlePath(bundle.reviewId, bundle.round, "index.html"), html).href
  console.log(JSON.stringify({ desk, entry, targetId: target.reviewId, targetData: textItem }))
  return yield* Effect.never
})))
