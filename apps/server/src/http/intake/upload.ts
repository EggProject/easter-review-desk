import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { UploadRefused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect } from "effect"
import { Multipart } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiError } from "effect/http-api"
import { saveUpload } from "../../reviews/intake/save.ts"
import { MissingReview } from "../../reviews/lifecycle/errors.ts"

export const uploadHandler = HttpApiBuilder.handler(
  HttpApi.make("review-desk").add(ReviewsGroup), "reviews", "upload",
  ({ payload, request }) => Effect.gen(function* () {
    const parts = yield* Effect.orDie(request.multipart)
    const files = Object.values(parts).flatMap((part) => typeof part === "string" ? [] : part.filter(Multipart.isPersistedFile))
    return yield* saveUpload(payload.meta, files).pipe(Effect.catch((error): Effect.Effect<
      never, UploadRefused | HttpApiError.NotFound
    > => {
      if (error instanceof UploadRefused) return Effect.fail(error)
      if (error instanceof MissingReview) return Effect.fail(new HttpApiError.NotFound({}))
      return Effect.die(error)
    }))
  }),
)
