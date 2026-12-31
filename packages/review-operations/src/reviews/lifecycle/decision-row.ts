import { BatchSummary } from "@easter-review-desk/domain-schemas/batch-summary"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Schema } from "effect"

export const storedBatch = Schema.NullOr(Schema.fromJsonString(BatchSummary))
export const DecisionRow = Schema.Struct({
  ...Decision.fields,
  optionId: Schema.NullOr(Schema.String),
  batch: storedBatch,
})

export function readDecisionRow({ optionId, batch, ...decision }: typeof DecisionRow.Type): Decision {
  return {
    ...decision,
    ...(optionId === null ? {} : { optionId }),
    ...(batch === null ? {} : { batch }),
  }
}
