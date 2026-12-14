import { Schema, Struct } from "effect"
import { Decision } from "../domain/decision.ts"
import { Timestamp } from "./wire-values.ts"

export const DecisionRow = Schema.Struct({
  ...Struct.pick(Decision.fields, ["id", "outcome", "optionLabel", "note", "reviewTitle"]),
  at: Timestamp,
})
export type DecisionRow = typeof DecisionRow.Type
