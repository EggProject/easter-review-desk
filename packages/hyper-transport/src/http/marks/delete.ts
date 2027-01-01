import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { deleteMark } from "@easter-review-desk/review-operations/review-operations"
import { marksApi } from "./api.ts"
import { markHttpError } from "./errors.ts"

export const deleteMarkHandler = HttpApiBuilder.handler(marksApi, "reviews", "deleteMark", ({ params }) =>
  deleteMark(params.reviewId, params.markerId).pipe(Effect.catch(markHttpError)))
