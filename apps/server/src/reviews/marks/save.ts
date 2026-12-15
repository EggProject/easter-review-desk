import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Effect } from "effect"
import { readCurrentMarkRound } from "./rounds.ts"
import { nextMarkNumber } from "./rows.ts"
import { withMarkTransaction } from "./transaction.ts"
import { requireOpenReview } from "./writable.ts"
import { writeMark } from "./write.ts"

export const saveMark = Effect.fnUntraced(function* (reviewId: string, input: SaveMarkRequest) {
  return yield* withMarkTransaction((captures) => Effect.gen(function* () {
    yield* requireOpenReview(reviewId)
    const round = yield* readCurrentMarkRound(reviewId)
    const n = yield* nextMarkNumber(reviewId)
    return yield* writeMark(reviewId, round, { ...input, n }, captures)
  }))
})
