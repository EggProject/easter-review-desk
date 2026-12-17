import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { UploadRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { UploadRefused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect, Option, Schema } from "effect"
import { Multipart } from "effect/http"
import { HttpApiError, type HttpApiEndpoint } from "effect/http-api"
import { saveUpload } from "../../reviews/intake/save.ts"
import { MissingReview } from "../../reviews/lifecycle/errors.ts"

const decodeUpload = Schema.decodeUnknownEffect(UploadRequest)
const decodeMetaRecord = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)))
const decodedUpload = Schema.decodeUnknownOption(UploadRequest)
const readUpload = (parts: Multipart.Persisted) => decodeUpload(parts).pipe(
  Effect.mapError((error) => {
    const raw = decodeMetaRecord(parts.meta)
    if (Option.isSome(raw) && raw.value.kind === "video" && Object.hasOwn(raw.value, "src")) {
      const meta = { ...raw.value }
      delete meta.src
      if (Option.isSome(decodedUpload({ ...parts, meta: JSON.stringify(meta) }))) {
        return new UploadRefused({
          reason: "missing",
          message: "Expected a non-blank video source.",
        })
      }
    }
    return new HttpApiError.BadRequestProblem({ detail: error.message })
  }),
)

export const uploadHandler = ({ request }: HttpApiEndpoint.RequestRaw<
  typeof ReviewsGroup.endpoints.upload
>) => Effect.gen(function* () {
  const parts = yield* request.multipart.pipe(
    Effect.mapError((error) => new HttpApiError.BadRequestProblem({ detail: error.message })),
  )
  const { meta } = yield* readUpload(parts)
  const files = Object.values(parts).flatMap((part) => typeof part === "string" ? [] : part.filter(Multipart.isPersistedFile))
  return yield* saveUpload(meta, files).pipe(Effect.catch((error): Effect.Effect<
    never, UploadRefused | HttpApiError.NotFound
  > => {
    if (error instanceof UploadRefused) return Effect.fail(error)
    if (error instanceof MissingReview) return Effect.fail(new HttpApiError.NotFound({}))
    return Effect.die(error)
  }))
})
