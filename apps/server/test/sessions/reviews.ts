import { Effect } from "effect"
import { IntakeDelivery } from "../../src/reviews/intake/delivery.ts"
import { IntakeFolder } from "../../src/reviews/intake/save.ts"
import { webIntake } from "../reviews/intake/http.ts"
import { form, textItem, upload } from "../reviews/intake/requests.ts"

export const openReviewHttp = (folder: string) => webIntake.pipe(
  Effect.provideService(IntakeFolder, folder),
  Effect.provideService(IntakeDelivery, { deliver: () => Effect.succeed("window") }),
)

export const seedReview = Effect.fnUntraced(function* (request: Effect.Success<typeof webIntake>, sessionId: string) {
  const title = `Kosár: ${sessionId}`
  const { reviewId: id } = yield* upload(request, form({ ...textItem, issueKey: "", title, sessionId }), title)
  return { id, sessionId, title }
})
