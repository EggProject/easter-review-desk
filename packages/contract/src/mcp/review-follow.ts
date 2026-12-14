import { Schema } from "effect"
import { FollowAnswer, WorkingTask } from "./tasks.ts"

export const ReviewFollowInput = Schema.Struct({ review_id: Schema.String })
export type ReviewFollowInput = typeof ReviewFollowInput.Type

export const ReviewFollowResult = Schema.Union([FollowAnswer, WorkingTask])
export type ReviewFollowResult = typeof ReviewFollowResult.Type
