import type { UploadResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Context, Effect } from "effect"

export class IntakeDelivery extends Context.Service<IntakeDelivery, {
  readonly deliver: (reviewId: string) => Effect.Effect<UploadResponse["delivery"]>
}>()("server/reviews/intake/IntakeDelivery") {}
