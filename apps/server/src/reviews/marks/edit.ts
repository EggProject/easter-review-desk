import type { EditMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { markAppearance } from "./appearance.ts"
import { MarkRefusal } from "./errors.ts"
import { encodeMark } from "./rows.ts"
import { readWritableMark } from "./writable.ts"

export const editMark = Effect.fnUntraced(function* (reviewId: string, markerId: string, input: EditMarkRequest) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const { marker, kind } = yield* readWritableMark(reviewId, markerId)
    const note = input.note.trim()
    if (!note) return yield* new MarkRefusal({ reason: "note" })
    const updated = { ...marker, note, ...markAppearance(kind, { ...marker, ...input }) }
    yield* sql`UPDATE review_mark SET marker = ${encodeMark(updated)} WHERE id = ${markerId}`
    return updated
  }))
})
