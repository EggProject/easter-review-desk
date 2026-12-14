import { randomUUID } from "node:crypto"
import { join } from "node:path"
import type { MarkPicture } from "@easter-review-desk-mcp/contract/domain/mark"
import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import type { MarkerResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { DateTime, Effect, FileSystem, Struct } from "effect"
import { SqlClient } from "effect/sql"
import { IntakeFolder } from "../intake/save.ts"
import { markAppearance } from "./appearance.ts"
import { saveCrop, saveSelection, selectionBytes } from "./capture.ts"
import { MarkRefusal } from "./errors.ts"
import { readCurrentMarkRound } from "./rounds.ts"
import { encodeMark, nextMarkNumber } from "./rows.ts"
import { resolveTarget } from "./target.ts"
import { requireOpenReview } from "./writable.ts"

export const saveMark = Effect.fnUntraced(function* (reviewId: string, input: SaveMarkRequest) {
  const sql = yield* SqlClient.SqlClient
  const folder = yield* IntakeFolder
  return yield* sql.withTransaction(Effect.gen(function* () {
    yield* requireOpenReview(reviewId)
    const round = yield* readCurrentMarkRound(reviewId)
    const note = input.note.trim()
    if (!note) return yield* new MarkRefusal({ reason: "note" })
    const target = yield* resolveTarget(round, input)
    const n = yield* nextMarkNumber(reviewId)
    const id = randomUUID()
    const agentAt = input.author === "agent" ? DateTime.formatIso(yield* DateTime.now) : undefined
    const write = (picture?: MarkPicture, name?: string) => {
      const marker = {
        ...Struct.omit(input, ["kind", "color", "shape", "picture", "htmlPage"]), id, n, note,
        ...markAppearance(input.kind, input),
        ...(target.type === "html" ? { htmlPage: target.htmlPage } : {}),
        ...(picture === undefined ? {} : { picture }),
      } satisfies MarkerResponse
      return sql`
        INSERT INTO review_mark (id, review_id, round, n, marker, capture)
        VALUES (${id}, ${reviewId}, ${round.n}, ${n}, ${encodeMark(marker, agentAt)}, ${name ?? null})
      `.pipe(Effect.as(marker))
    }

    if (target.type === "html") {
      const selection = yield* selectionBytes(target.picture)
      return yield* saveSelection(folder, target.picture, selection, write)
    }
    if (target.type === "image") {
      const fs = yield* FileSystem.FileSystem
      const crop = yield* saveCrop(folder, target.name, target.area)
      // The image service publishes the crop before the referencing row is inserted.
      return yield* write(crop.picture, crop.name).pipe(
        Effect.onError(() => fs.remove(join(folder, "media", crop.name), { force: true }).pipe(Effect.orDie)),
      )
    }
    return yield* write()
  })).pipe(Effect.uninterruptible)
})
