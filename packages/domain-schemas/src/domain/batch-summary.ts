import { Schema } from "effect"
import { Shot } from "./media.ts"

const BatchNote = Schema.Struct({
  page: Schema.String,
  width: Shot.fields.width,
  mark: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
  text: Schema.String,
})

export const BatchSummary = Schema.Struct({
  ok: Schema.Natural,
  change: Schema.Natural,
  notes: Schema.Array(BatchNote),
})
export type BatchSummary = typeof BatchSummary.Type
