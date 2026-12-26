import { createHash, randomUUID } from "node:crypto"
import { join } from "node:path"
import type { UploadMeta } from "@easter-review-desk/contract/http/reviews/requests"
import { UploadRefused } from "@easter-review-desk/contract/http/reviews/responses"
import { Effect, FileSystem, Schema, Stream } from "effect"
import { ImageService } from "../../media/images/service.ts"
import { picturesIn } from "./references.ts"
import type { stageUpload } from "./stage.ts"

export const RoundMedia = Schema.fromJsonString(Schema.Struct({
  files: Schema.Array(Schema.Struct({ path: Schema.String, name: Schema.String, hash: Schema.String })),
  pictures: Schema.Array(Schema.Struct({ path: Schema.String, measuredWidth: Schema.Number, height: Schema.Number })),
}))

export const measureUpload = Effect.fnUntraced(function* (
  meta: UploadMeta,
  staged: Effect.Success<ReturnType<typeof stageUpload>>["media"],
) {
  const fs = yield* FileSystem.FileSystem
  const images = yield* ImageService
  const warnings: string[] = []
  const pictures = new Map<string, (typeof RoundMedia.Type.pictures)[number]>()
  const files: Array<(typeof RoundMedia.Type.files)[number]> = []
  const directory = randomUUID()
  if (staged !== undefined) {
    for (const { path, width } of picturesIn(meta)) {
      let picture = pictures.get(path)
      if (picture === undefined) {
        const name = staged.files.get(path)
        if (name === undefined) return yield* Effect.die(new Error(`Missing validated picture: ${path}`))
        const bytes = yield* fs.readFile(join(staged.folder, name))
        // The decoder cannot be stopped. Waiting for it keeps one picture in memory at a time.
        const size = yield* images.measure(bytes).pipe(
          Effect.mapError(({ message }) => new UploadRefused({ reason: "archive", message: `${path}: ${message}` })),
          Effect.uninterruptible,
        )
        picture = { path, measuredWidth: size.width, height: size.height }
        pictures.set(path, picture)
      }
      if (width !== picture.measuredWidth) {
        warnings.push(`${String(width)}-nak jelölve, ${String(picture.measuredWidth)} képpontnak mérve`)
      }
    }
    for (const [path, name] of staged.files) {
      const digest = yield* Stream.runFold(fs.stream(join(staged.folder, name), { chunkSize: 4_194_304 }), () => createHash("sha256"),
        (hash, chunk) => hash.update(chunk))
      files.push({ path, name: join(directory, name), hash: digest.digest("hex") })
    }
  }
  return {
    warnings,
    media: { files, pictures: [...pictures.values()] },
    publish: staged === undefined ? undefined : { staged: staged.folder, directory },
  }
})
