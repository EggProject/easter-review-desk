import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { UploadMeta, UploadRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { UploadRefused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect, Option, Schema } from "effect"
import { Multipart } from "effect/http"
import { HttpApiError, type HttpApiEndpoint } from "effect/http-api"
import { saveUpload } from "../../reviews/intake/save.ts"
import { MissingReview } from "../../reviews/lifecycle/errors.ts"

const decodeUpload = Schema.decodeUnknownEffect(UploadRequest)
const decodeMetaRecord = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)))
const validMeta = Schema.is(UploadMeta)
const readUpload = (parts: Multipart.Persisted) => decodeUpload(parts).pipe(
  Effect.mapError((error) => {
    const raw = decodeMetaRecord(parts.meta)
    if (Option.isSome(raw) && raw.value.kind === "video") {
      const { src, ...meta } = raw.value
      if (validMeta(raw.value)) {
        const message = raw.value.src === undefined ? "A video requires a source file." : `Missing uploaded file: ${raw.value.src}`
        return new UploadRefused({ reason: "missing", message })
      }
      if (src !== undefined && validMeta(meta)) {
        return new UploadRefused({ reason: "missing", message: "Expected a non-blank video source." })
      }
    }
    return new HttpApiError.BadRequestProblem({ detail: error.message })
  }),
)

type UploadInput = HttpApiEndpoint.RequestRaw<typeof ReviewsGroup.endpoints.upload>

export const prepareUpload = Effect.fnUntraced(function* ({ request }: UploadInput) {
  const parts = yield* request.multipart.pipe(
    Effect.mapError((error) => new HttpApiError.BadRequestProblem({ detail: error.message })),
  )
  const { meta } = yield* readUpload(parts)
  const files = Object.values(parts).flatMap((part) => typeof part === "string" ? [] : part.filter(Multipart.isPersistedFile))
  return saveUpload(meta, files).pipe(Effect.catch((error): Effect.Effect<
    never, UploadRefused | HttpApiError.NotFound
  > => {
    if (error instanceof UploadRefused) return Effect.fail(error)
    if (error instanceof MissingReview) return Effect.fail(new HttpApiError.NotFound({}))
    return Effect.die(error)
  }))
})

export const uploadHandler = (input: UploadInput) => Effect.flatten(prepareUpload(input))
