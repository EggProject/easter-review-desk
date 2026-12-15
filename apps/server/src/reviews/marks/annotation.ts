import type { AnnotationRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import type { AnnotationResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect } from "effect"
import { comment } from "../lifecycle/comment.ts"
import { MarkRefusal } from "./errors.ts"
import { readCurrentMarkRound } from "./rounds.ts"
import { hasMarkNumber } from "./rows.ts"
import { withMarkTransaction } from "./transaction.ts"
import { requireOpenReview } from "./writable.ts"
import { writeMark } from "./write.ts"

export const saveAnnotation = Effect.fnUntraced(function* (reviewId: string, input: AnnotationRequest) {
  return yield* withMarkTransaction((captures) => Effect.gen(function* () {
    const round = yield* readCurrentMarkRound(reviewId)
    if (input.round !== round.n) return yield* new MarkRefusal({ reason: "round" })
    if (input.marks.length > 0) yield* requireOpenReview(reviewId)

    const marks = yield* Effect.forEach(input.marks, Effect.fnUntraced(function* (mark) {
      if (yield* hasMarkNumber(reviewId, mark.n)) return yield* new MarkRefusal({ reason: "number" })
      const wholeElement = mark.kind === "html" || mark.anchor !== undefined ? 1 : 0
      const region = mark.kind === "text" || mark.kind === "video" ? { x: 0, y: 0, w: 0, h: 0 }
        : { x: mark.x ?? 0, y: mark.y ?? 0, w: mark.w ?? wholeElement, h: mark.h ?? wholeElement }
      return yield* writeMark(reviewId, round, { ...mark, ...region, author: "agent" }, captures, true)
    }))
    const savedComment = input.comment === undefined ? undefined
      : yield* comment(reviewId, { author: "agent", text: input.comment })
    return { marks, ...(savedComment === undefined ? {} : { comment: savedComment }) } satisfies AnnotationResponse
  }))
})
