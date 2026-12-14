import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { editMark } from "../../reviews/marks/edit.ts"
import { marksApi } from "./api.ts"
import { markHttpError } from "./errors.ts"

export const editMarkHandler = HttpApiBuilder.handler(marksApi, "reviews", "editMark", ({ params, payload }) =>
  editMark(params.reviewId, params.markerId, payload).pipe(Effect.catch(markHttpError)))
