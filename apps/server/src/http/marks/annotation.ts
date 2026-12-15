import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { saveAnnotation } from "../../reviews/marks/annotation.ts"
import { marksApi } from "./api.ts"
import { markHttpError } from "./errors.ts"

export const saveAnnotationHandler = HttpApiBuilder.handler(marksApi, "reviews", "saveAnnotation", ({ params, payload }) =>
  saveAnnotation(params.reviewId, payload).pipe(Effect.catch(markHttpError)))
