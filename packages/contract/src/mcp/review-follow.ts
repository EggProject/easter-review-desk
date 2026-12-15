import { Schema } from "effect"
import { WithdrawalResult } from "../http/tasks/results.ts"
import { FollowAnswer, WorkingTask } from "./tasks.ts"
import { callToolResult } from "./tool-result.ts"

export const ReviewFollowInput = Schema.Struct({ review_id: Schema.String })
export type ReviewFollowInput = typeof ReviewFollowInput.Type

export const ReviewFollowResult = Schema.Union([FollowAnswer, WorkingTask, callToolResult(WithdrawalResult)])
export type ReviewFollowResult = typeof ReviewFollowResult.Type
