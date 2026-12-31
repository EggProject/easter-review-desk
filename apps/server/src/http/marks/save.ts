import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { saveMark } from "@easter-review-desk/review-operations/review-operations"
import { marksApi } from "./api.ts"
import { markHttpError } from "./errors.ts"

export const saveMarkHandler = HttpApiBuilder.handler(marksApi, "reviews", "saveMark", ({ params, payload }) =>
  saveMark(params.reviewId, payload).pipe(Effect.catch(markHttpError)))
