import { Effect } from "effect"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { webIntake } from "../reviews/intake/http.ts"
import { form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"

export const openReviewHttp = (folder: string) => webIntake.pipe(
  Effect.provideService(IntakeFolder, folder),
)

export const seedReview = Effect.fnUntraced(function* (request: Effect.Success<typeof webIntake>, sessionId: string) {
  const title = `Kosár: ${sessionId}`
  const { reviewId: id } = yield* upload(request, form({ ...textItem, issueKey: "", title, sessionId }), title)
  return { id, sessionId, title }
})
