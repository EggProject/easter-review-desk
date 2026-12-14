import { MediaGroup } from "@easter-review-desk-mcp/contract/http/media/group"
import { RangeNotSatisfiable } from "@easter-review-desk-mcp/contract/http/media/responses"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiSchema } from "effect/http-api"
import { openMedia, readBytes } from "../../media/files/read.ts"
import { parseRange } from "./range.ts"

export const MediaApi = HttpApi.make("review-desk").add(MediaGroup)

export const mediaHandlers = (folder: string) => HttpApiBuilder.group(MediaApi, "media", (handlers) =>
  handlers.handle("read", ({ params, headers }) => Effect.scoped(Effect.gen(function* () {
    const { file, size } = yield* openMedia(folder, params.key)
    const range = parseRange(headers.range, size)
    if (range === undefined) return yield* readBytes(file, 0, size)
    if (range.start >= size) return yield* new RangeNotSatisfiable({ size })
    const body = yield* readBytes(file, range.start, range.end - range.start + 1)
    return HttpApiSchema.withHeaders({ body, headers: { "content-range": `bytes ${String(range.start)}-${String(range.end)}/${String(size)}` } })
  }))))
