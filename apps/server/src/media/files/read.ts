import { join } from "node:path"
import { ByteSize, Effect, FileSystem } from "effect"
import { HttpApiError } from "effect/http-api"

export const openMedia = Effect.fnUntraced(function* (folder: string, key: string) {
  if (key.startsWith(".") || key.includes("/") || key.includes("\\")) {
    return yield* new HttpApiError.NotFound()
  }
  const fs = yield* FileSystem.FileSystem
  const file = yield* fs.open(join(folder, "media", key), { noFollow: true }).pipe(
    Effect.catch((error) => {
      const tag = error.reason._tag
      return tag === "NotFound" || tag === "BadResource" || tag === "BadArgument"
        ? Effect.fail(new HttpApiError.NotFound())
        : Effect.die(error)
    }),
  )
  const info = yield* file.stat.pipe(Effect.orDie)
  if (info.type !== "File") return yield* new HttpApiError.NotFound()
  return { file, size: ByteSize.toNumberUnsafe(info.size) }
})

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
