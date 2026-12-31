import { AnnotationRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { Effect, Schema } from "effect"
import { HttpApiError } from "effect/http-api"
import type { HttpApiEndpoint } from "effect/http-api"
import { saveAnnotation } from "@easter-review-desk/review-operations/review-operations"
import { marksApi } from "./api.ts"
import { markHttpError } from "./errors.ts"

export const saveAnnotationHandler = ({ params, request }: HttpApiEndpoint.RequestRaw<
  typeof marksApi.groups.reviews.endpoints.saveAnnotation
>) => Effect.gen(function* () {
  const body = yield* request.json.pipe(
    Effect.mapError(() => new HttpApiError.BadRequestProblem({ detail: "Expected a JSON body" })),
  )
  const payload = yield* Schema.decodeUnknownEffect(AnnotationRequest)(body).pipe(
    Effect.mapError((error) => new HttpApiError.BadRequestProblem({ detail: error.message })),
  )
  return yield* saveAnnotation(params.reviewId, payload).pipe(Effect.catch(markHttpError))
})
