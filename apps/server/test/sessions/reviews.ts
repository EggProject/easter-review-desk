import { Effect } from "effect"
import { readReview } from "../../src/queries/review.ts"
import { IntakeDelivery } from "../../src/reviews/intake/delivery.ts"
import { IntakeFolder } from "../../src/reviews/intake/save.ts"
import { webIntake } from "../reviews/intake/http.ts"
import { form, textItem, upload } from "../reviews/intake/requests.ts"

export const seedReview = Effect.fnUntraced(function* (folder: string, sessionId: string) {
  const request = yield* webIntake.pipe(
    Effect.provideService(IntakeFolder, folder),
    Effect.provideService(IntakeDelivery, { deliver: () => Effect.succeed("window") }),
  )
  const title = `Kosár: ${sessionId}`
  const { reviewId } = yield* upload(request, form({ ...textItem, title, sessionId }), title)
  return yield* readReview(reviewId)
})
