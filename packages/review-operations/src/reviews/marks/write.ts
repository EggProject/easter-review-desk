import { randomUUID } from "node:crypto"
import type { MarkPicture } from "@easter-review-desk/domain-schemas/mark"
import type { SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import type { MarkerResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { DateTime, Effect, Struct } from "effect"
import { SqlClient } from "effect/sql"
import { markAppearance } from "./appearance.ts"
import { saveCrop, saveSelection, selectionBytes } from "./capture.ts"
import { MarkRefusal } from "./errors.ts"
import type { MarkRound } from "./rounds.ts"
import { encodeMark } from "./rows.ts"
import { resolveTarget } from "./target.ts"
import type { MarkCaptures } from "./transaction.ts"

export const writeMark = Effect.fnUntraced(function* (
  reviewId: string,
  round: MarkRound,
  input: SaveMarkRequest & { readonly n: number },
  { folder, record }: MarkCaptures,
  agentAnnotation: boolean = false,
) {
  const trimmed = input.note.trim()
  if (!trimmed) return yield* new MarkRefusal({ reason: "note" })
  const note = agentAnnotation ? input.note : trimmed
  const target = yield* resolveTarget(round, input, agentAnnotation)
  const sql = yield* SqlClient.SqlClient
  const id = randomUUID()
  const { n } = input
  const agentAt = input.author === "agent" ? DateTime.formatIso(yield* DateTime.now) : undefined
  const write = (picture?: MarkPicture, name?: string) => {
    const marker = {
      ...Struct.omit(input, ["kind", "color", "shape", "picture", "htmlPage"]), id, note,
      ...markAppearance(input.kind, input),
      ...(target.type === "html" ? { htmlPage: target.htmlPage } : {}),
      ...(picture === undefined ? {} : { picture }),
    } satisfies MarkerResponse
    return sql`
      INSERT INTO review_mark (id, review_id, round, n, marker, capture)
      VALUES (${id}, ${reviewId}, ${round.n}, ${n}, ${encodeMark(marker, agentAt)}, ${name ?? null})
    `.pipe(Effect.as(marker))
  }

  const capture = target.type === "html" && target.picture !== undefined
    ? saveSelection(folder, target.picture, yield* selectionBytes(target.picture))
    : target.type === "image" ? saveCrop(folder, target.name, target.area) : undefined
  if (capture) {
    // Record ownership only after the file operation finishes. Keep the
    // following row insert interruptible while it waits on the database.
    const saved = yield* Effect.uninterruptible(Effect.gen(function* () {
      const result = yield* capture
      record(result.name)
      return result
    }))
    return yield* write(saved.picture, saved.name)
  }
  return yield* write()
})
