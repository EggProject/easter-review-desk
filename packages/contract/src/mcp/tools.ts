import { DecisionsSearchInput, DecisionsSearchResult } from "./decisions-search.ts"
import { DeskOpenInput, DeskOpenResult } from "./desk-open.ts"
import { ToolError } from "./errors.ts"
import { ReviewAnnotateInput, ReviewAnnotateResult } from "./review-annotate.ts"
import { ReviewFollowInput, ReviewFollowResult } from "./review-follow.ts"
import { ReviewGetInput, ReviewGetResult } from "./review-get.ts"
import { ReviewSendInput, ReviewSendResult, reviewSendDescription } from "./review-send.ts"
import { ReviewWithdrawInput, ReviewWithdrawResult } from "./review-withdraw.ts"
import { SubmissionAssignInput, SubmissionAssignResult } from "./submission-assign.ts"
import { SubmissionsListInput, SubmissionsListResult } from "./submissions-list.ts"

export { mcpParseOptions } from "./wire-values.ts"

export const tools = {
  review_send: { input: ReviewSendInput, result: ReviewSendResult, error: ToolError, description: reviewSendDescription },
  review_follow: { input: ReviewFollowInput, result: ReviewFollowResult, error: ToolError },
  review_get: { input: ReviewGetInput, result: ReviewGetResult, error: ToolError },
  review_annotate: { input: ReviewAnnotateInput, result: ReviewAnnotateResult, error: ToolError },
  review_withdraw: { input: ReviewWithdrawInput, result: ReviewWithdrawResult, error: ToolError },
  decisions_search: { input: DecisionsSearchInput, result: DecisionsSearchResult, error: ToolError },
  desk_open: { input: DeskOpenInput, result: DeskOpenResult, error: ToolError },
  submissions_list: { input: SubmissionsListInput, result: SubmissionsListResult, error: ToolError },
  submission_assign: { input: SubmissionAssignInput, result: SubmissionAssignResult, error: ToolError },
} as const
export type ToolName = keyof typeof tools
