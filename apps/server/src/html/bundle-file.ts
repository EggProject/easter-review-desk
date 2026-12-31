import { UploadMeta, uploadNeedsZip } from "@easter-review-desk/http-contract/reviews/requests"
import { Effect, Schema } from "effect"
import { HttpApiError } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { openMedia, readBytes } from "@easter-review-desk/storage/files"
import { RoundMedia } from "@easter-review-desk/review-operations/review-operations"

const decodeRound = Schema.decodeUnknownSync(Schema.Struct({
  content: Schema.fromJsonString(UploadMeta),
  media: RoundMedia,
}))

export const readBundleFile = Effect.fnUntraced(function* (
  folder: string, reviewId: string, round: number, path: string,
) {
  const sql = yield* SqlClient.SqlClient
  const [row] = yield* sql`
    SELECT content, media FROM review_intake WHERE review_id = ${reviewId} AND n = ${round}
  `.pipe(Effect.orDie)
  if (row === undefined) return yield* new HttpApiError.NotFound()
  const { content, media } = decodeRound(row)
  const member = media.files.find((file) => file.path === path)
  if (!uploadNeedsZip(content) || member === undefined) return yield* new HttpApiError.NotFound()

  const { file, size } = yield* openMedia(folder, member.name)
  const body = yield* readBytes(file, 0, size)
  const states = [content.html, ...(content.options ?? []).map(({ bundle }) => bundle)]
    .flatMap((bundle) => bundle?.states ?? [])
  const isEntry = states.some(({ folder, entry }) =>
    path === (folder === "" || folder === "." ? entry : `${folder.replace(/\/+$/, "")}/${entry}`))
  const contentType = isEntry ? "text/html;charset=utf-8" : Bun.file(path).type
  return { body, contentType }
}, Effect.scoped)
