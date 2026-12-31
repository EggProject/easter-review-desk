import { Schema, Struct } from "effect"
import { Decision } from "./decision.ts"
import { Outcome } from "./review.ts"
import { Timestamp } from "./timestamp.ts"

export const decisionSearchFields = {
  text: Schema.optionalKey(Schema.String),
  issue: Schema.optionalKey(Schema.String),
  outcome: Schema.optionalKey(Outcome),
}

export const decisionRowFields = {
  ...Struct.pick(Decision.fields, ["id", "outcome", "optionLabel", "note", "reviewTitle"]),
  at: Timestamp,
}
