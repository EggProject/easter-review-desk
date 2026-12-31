import { Schema } from "effect"
export { Acknowledgment as ReviewWithdrawResult } from "./tool-result.ts"

export const ReviewWithdrawInput = Schema.Struct({ review_id: Schema.String, reason: Schema.NonEmptyString })
export type ReviewWithdrawInput = typeof ReviewWithdrawInput.Type
