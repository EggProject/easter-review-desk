import { Effect } from "effect"
import { readItem } from "../lifecycle/item.ts"
import { MarkRefusal, MissingMark } from "./errors.ts"
import { agentMarks, readCurrentMarkRound } from "./rounds.ts"
import { readStoredMarkRows } from "./rows.ts"

export const requireOpenReview = Effect.fnUntraced(function* (reviewId: string) {
  const { status } = yield* readItem(reviewId)
  if (status !== "waiting-user") return yield* new MarkRefusal({ reason: "status" })
})

export const readWritableMark = Effect.fnUntraced(function* (reviewId: string, markerId: string) {
  const item = yield* readItem(reviewId)
  const round = yield* readCurrentMarkRound(reviewId)
  const uploaded = agentMarks(round).some(({ id }) => id === markerId)
  const marks = yield* readStoredMarkRows(reviewId, round.n)
  const row = marks.find(({ marker }) => marker.id === markerId)
  if (uploaded || row !== undefined) {
    if (item.status !== "waiting-user") return yield* new MarkRefusal({ reason: "status" })
    if (uploaded || row?.marker.author === "agent") return yield* new MarkRefusal({ reason: "author" })
  }
  if (row === undefined) return yield* new MissingMark({ markerId })
  return { ...row, kind: item.kind }
})
