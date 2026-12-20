import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import type { ReviewWithdrawInput } from "@easter-review-desk-mcp/contract/mcp/review-withdraw"
import { ReviewWithdrawResult } from "@easter-review-desk-mcp/contract/mcp/review-withdraw"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/wire-values"
import { WithdrawResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Schema } from "effect"
import { failure, type ReviewChangeRequest } from "../review-annotate/server.ts"

const decodeWithdraw = Schema.decodeUnknownSync(WithdrawResponse)
const decodeResult = Schema.decodeUnknownSync(ReviewWithdrawResult, mcpParseOptions)

const refusals = {
  reason: "üres indok",
  status: "a tétel már nem vonható vissza",
}

export async function withdrawReview(request: ReviewChangeRequest, input: ReviewWithdrawInput) {
  const response = await request(reviewsRoutes.withdraw.replace(":reviewId", encodeURIComponent(input.review_id)), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason: input.reason }),
  })
  if (response.status === 404) throw new Error(`${input.review_id}: ismeretlen tétel.`)
  if (!response.ok) throw await failure(response, input.review_id, refusals)
  decodeWithdraw(await response.json())
  return decodeResult({ content: [{ type: "text", text: "Tétel visszavonva." }] })
}
