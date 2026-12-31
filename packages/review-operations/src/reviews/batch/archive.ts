import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { Effect } from "effect"
import { readOwnMarkRows } from "../marks/rows.ts"
import { summarizeBatch } from "./finish.ts"
import { readFrameResults } from "./results.ts"

export const restoreArchivedBatch = Effect.fnUntraced(function* (
  id: string, reviewId: string, n: number, content: typeof UploadMeta.Type,
) {
  const results = yield* readFrameResults(reviewId, n)
  // Older uploads can repeat an identifier. Each occurrence shares the result but keeps its own page and width.
  const frameIds = new Set<string>()
  const frames = []
  for (const { id: frameId, page, image } of content.frames ?? []) {
    const result = results.get(frameId)
    if (!result) return yield* Effect.fail(new Error(`Missing archived result for ${id}, frame ${frameId}`))
    frameIds.add(frameId)
    frames.push({ ...result, page, width: image.width })
  }
  if (!frames.length || results.size !== frameIds.size) return yield* Effect.fail(new Error(`Invalid archived results for ${id}`))
  return summarizeBatch(frames, yield* readOwnMarkRows(reviewId, n))
})
