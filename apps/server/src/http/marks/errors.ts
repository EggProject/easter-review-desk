import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect } from "effect"
import { HttpApiError } from "effect/http-api"
import type { SqlError } from "effect/sql"
import type { MarkRefusal, MissingMark } from "../../reviews/marks/errors.ts"
import type { MissingReview } from "../../reviews/lifecycle/errors.ts"

export const markHttpError = (error: MarkRefusal | MissingMark | MissingReview | SqlError.SqlError):
  Effect.Effect<never, Refused | HttpApiError.NotFound> => {
  switch (error._tag) {
    case "MarkRefusal": return Effect.fail(new Refused({ reason: error.reason }))
    case "MissingMark":
    case "MissingReview": return Effect.fail(new HttpApiError.NotFound())
    case "SqlError": return Effect.die(error)
  }
}
