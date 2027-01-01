import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { UploadMeta, UploadRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { UploadRefused } from "@easter-review-desk/http-contract/reviews/responses"
import { Effect, Option, Schema } from "effect"
import { Multipart } from "effect/http"
import { HttpApiError, type HttpApiEndpoint } from "effect/http-api"
import { MissingReview, prepareSave } from "@easter-review-desk/review-operations/review-operations"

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

const answerFailure = (error: unknown): Effect.Effect<never, UploadRefused | HttpApiError.NotFound> => {
  if (error instanceof UploadRefused) return Effect.fail(error)
  if (error instanceof MissingReview) return Effect.fail(new HttpApiError.NotFound({}))
  return Effect.die(error)
}

// The scope of the caller holds the staged files until the returned write has published them.
export const prepareUpload = Effect.fnUntraced(function* (
  { request }: UploadInput,
) {
  const parts = yield* request.multipart.pipe(
    Effect.mapError((error) => new HttpApiError.BadRequestProblem({ detail: error.message })),
  )
  const { meta } = yield* readUpload(parts)
  const files = Object.values(parts).flatMap((part) => typeof part === "string" ? [] : part.filter(Multipart.isPersistedFile))
  const prepare = prepareSave(meta, files).pipe(
    Effect.catch(answerFailure),
    Effect.map((write) => write.pipe(Effect.catch(answerFailure))),
  )
  return { reviewId: meta.reviewId, prepare }
})

export const uploadHandler = (input: UploadInput) => Effect.scoped(Effect.flatMap(
  prepareUpload(input), ({ prepare }) => Effect.flatten(prepare),
))
