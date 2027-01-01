import { MediaGroup } from "@easter-review-desk/http-contract/media/group"
import { BinaryContentType, RangeNotSatisfiable } from "@easter-review-desk/http-contract/media/responses"
import { openMedia } from "@easter-review-desk/storage/files"
import { StorageSettings } from "@easter-review-desk/storage/settings"
import { Effect, FileSystem, Stream } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { parseRange } from "./range.ts"

export const MediaApi = HttpApi.make("review-desk").add(MediaGroup)

// Use the checked descriptor throughout the response. A short read only
// advances by the bytes actually delivered, even at the end of a range.
const mediaStream = (file: FileSystem.File, start: number, end: number, readChunkBytes: number) =>
  Stream.unfold(start, (position) => {
    if (position >= end) return Effect.succeed(undefined)
    const buffer = new Uint8Array(Math.min(readChunkBytes, end - position))
    return file.read(buffer, { position: BigInt(position) }).pipe(
      Effect.orDie,
      Effect.map((count) => {
        if (count === 0) throw new Error("Media ended before the requested length")
        return [buffer.subarray(0, count), position + count] as const
      }),
    )
  })

export const mediaHandlers = (folder: string) => HttpApiBuilder.group(MediaApi, "media", (handlers) =>
  handlers.handle("read", ({ params, headers }) => Effect.gen(function* () {
    const { mediaReadBytes } = yield* StorageSettings
    const { file, size } = yield* openMedia(folder, params.key)
    const range = parseRange(headers.range, size)
    if (range !== undefined && range.start >= size) return yield* new RangeNotSatisfiable({ size })
    const start = range?.start ?? 0
    const end = range === undefined ? size : range.end + 1
    return HttpServerResponse.stream(mediaStream(file, start, end, mediaReadBytes), {
      contentType: BinaryContentType,
      contentLength: end - start,
      ...(range === undefined ? {} : {
        status: 206,
        headers: { "content-range": `bytes ${String(start)}-${String(range.end)}/${String(size)}` },
      }),
    })
  })))
