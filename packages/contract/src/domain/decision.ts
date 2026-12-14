import { Schema } from "effect"
import { Outcome } from "./review.ts"

export const Decision = Schema.Struct({ id: Schema.String, reviewId: Schema.String, reviewTitle: Schema.String, issueKey: Schema.String, sessionId: Schema.String, outcome: Outcome, optionId: Schema.optional(Schema.String), optionLabel: Schema.String, note: Schema.String, at: Schema.String })
export type Decision = typeof Decision.Type
