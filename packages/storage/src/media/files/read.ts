import { StorageSettings } from "../../settings.ts"
import { join } from "node:path"
import { ByteSize, Effect, FileSystem } from "effect"
import { HttpApiError } from "effect/http-api"

export const openMedia = Effect.fnUntraced(function* (folder: string, key: string) {
  const { storage } = yield* StorageSettings
  const segments = key.split("/")
  if (key.includes("\\") || key.includes("\0") || segments.some((segment) => segment === "" || segment.startsWith("."))) {
    return yield* new HttpApiError.NotFound()
  }
  const fs = yield* FileSystem.FileSystem
  let path = join(folder, storage.media)
  for (const segment of segments) {
    const parent = yield* fs.lstat(path)
    if (parent.type !== "Directory") return yield* new HttpApiError.NotFound()
    path = join(path, segment)
  }
  const file = yield* fs.open(path, { noFollow: storage.noFollow })
  const info = yield* file.stat.pipe(Effect.orDie)
  if (info.type !== "File") return yield* new HttpApiError.NotFound()
  return { file, size: ByteSize.toNumberUnsafe(info.size) }
}, Effect.catchTag("PlatformError", (error) => {
  const tag = error.reason._tag
  return tag === "NotFound" || tag === "BadResource" || tag === "BadArgument"
    ? Effect.fail(new HttpApiError.NotFound())
    : Effect.die(error)
}))

export const readBytes = Effect.fnUntraced(function* (file: FileSystem.File, start: number, length: number) {
  const buffer = new Uint8Array(length)
  let count = 0
  while (count < length) {
    const read = yield* file.read(buffer.subarray(count), { position: BigInt(start + count) }).pipe(Effect.orDie)
    if (read === 0) break
    count += read
  }
  return buffer.subarray(0, count)
})
