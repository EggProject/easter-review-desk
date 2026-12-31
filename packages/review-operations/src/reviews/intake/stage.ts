import { StorageSettings } from "@easter-review-desk/storage/settings"
import { join } from "node:path"
import { uploadNeedsZip, type UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { UploadRefused } from "@easter-review-desk/http-contract/reviews/responses"
import { rawUploadLimit } from "@easter-review-desk/http-contract/reviews/upload-limit"
import { ByteSize, Effect, FileSystem } from "effect"
import type { Multipart } from "effect/http"
import { checkAndExtractArchive } from "../../uploads/archive/index.ts"
import { namesIn } from "./references.ts"

interface StagedMedia {
  readonly folder: string
  readonly files: ReadonlyMap<string, string>
}

type ResolvedMeta = Omit<UploadMeta, "kind"> & (
  | { readonly kind: Exclude<UploadMeta["kind"], "video"> }
  | { readonly kind: "video"; readonly src: string }
)

const resolveVideo = (meta: UploadMeta, file: Multipart.PersistedFile | undefined, zip: boolean):
ResolvedMeta | UploadRefused => {
  const { kind } = meta
  if (kind !== "video") return { ...meta, kind }

  const src = meta.src === undefined && !zip ? file?.name : meta.src
  if (typeof src !== "string" || src.trim().length === 0) {
    return new UploadRefused({ reason: "missing", message: zip ? "A ZIP video requires a member path." : "A video requires a source file." })
  }
  return { ...meta, kind, src }
}

const zipRequired = () => new UploadRefused({ reason: "zip", message: "The upload must be a ZIP." })

const isZip = Effect.fnUntraced(function* ({ name, contentType, path }: Multipart.PersistedFile) {
  if (/\.zip$/i.test(name) || contentType === "application/zip" || contentType === "application/x-zip-compressed") {
    return true
  }
  const header = yield* Effect.tryPromise({
    try: () => Bun.file(path).slice(0, 4).arrayBuffer(),
    catch: () => new UploadRefused({ reason: "archive", message: `Cannot read ${name}.` }),
  })
  if (header.byteLength !== 4) return false
  const signature = new DataView(header).getUint32(0, true)
  return signature === 0x04034b50 || signature === 0x06054b50 || signature === 0x08074b50
})

const listFiles = Effect.fnUntraced(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem
  const paths = (yield* fs.readDirectory(folder, { recursive: true })).sort()
  const files = new Map<string, string>()
  for (const path of paths) {
    if ((yield* fs.stat(join(folder, path))).type === "File") files.set(path, path)
  }
  return files
})

export const stageUpload = Effect.fnUntraced(function* (
  dataFolder: string,
  meta: UploadMeta,
  uploads: readonly Multipart.PersistedFile[],
) {
  const { storage } = yield* StorageSettings
  const fs = yield* FileSystem.FileSystem
  const file = uploads[0]
  if (uploads.length > 1) return yield* zipRequired()
  const zip = file !== undefined && (yield* isZip(file))
  if (!zip && (uploadNeedsZip(meta) || (file !== undefined &&
    (yield* fs.stat(file.path)).size > ByteSize.bytes(rawUploadLimit)))) {
    return yield* zipRequired()
  }

  let staged: StagedMedia | undefined
  if (file !== undefined) {
    // Publish by renaming a hidden sibling. Moving a directory between
    // parents can serialize with unrelated renames on the entire volume.
    const folder = yield* fs.makeTempDirectoryScoped({
      directory: join(dataFolder, storage.media), prefix: storage.intakePrefix + storage.payload + "-",
    })
    if (zip) {
      // A disconnect waits for running writes, so nothing is written into the folder after its removal.
      yield* checkAndExtractArchive(file.path, [], folder).pipe(
        Effect.mapError(({ message }) => new UploadRefused({ reason: "archive", message })),
        Effect.uninterruptible,
      )
      staged = { folder, files: yield* listFiles(folder) }
    } else {
      yield* fs.copyFile(file.path, join(folder, storage.singleFile)).pipe(Effect.uninterruptible)
      staged = { folder, files: new Map([[file.name, storage.singleFile]]) }
    }
  }

  const resolved = resolveVideo(meta, file, zip)
  if (resolved instanceof UploadRefused) return yield* resolved
  for (const name of namesIn(resolved)) {
    if (!staged?.files.has(name)) {
      return yield* new UploadRefused({ reason: "missing", message: `Missing uploaded file: ${name}` })
    }
  }
  return { meta: resolved, media: staged }
})
