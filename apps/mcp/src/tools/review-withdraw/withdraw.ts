import type { ReviewWithdrawInput } from "@easter-review-desk-mcp/contract/mcp/review-withdraw"
import { ReviewWithdrawResult } from "@easter-review-desk-mcp/contract/mcp/review-withdraw"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/wire-values"
import { Refused, WithdrawResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Schema } from "effect"
import type { ReviewChangeRequest } from "../review-annotate/server.ts"

const decodeRefused = Schema.decodeUnknownOption(Schema.fromJsonString(Refused))
const decodeWithdraw = Schema.decodeUnknownSync(WithdrawResponse)
const decodeResult = Schema.decodeUnknownSync(ReviewWithdrawResult, mcpParseOptions)

const refusals = {
  kind: "a tétel fajtája nem támogatja a visszavonást",
  option: "ismeretlen javaslat",
  note: "üres megjegyzés",
  status: "a tétel már nem vonható vissza",
  reason: "üres indok",
  author: "a jelölés szerzője nem módosítható",
  unreviewed: "a tétel még nincs átnézve",
  round: "a tétel közben új kört kapott",
  number: "a jelölés száma már foglalt",
} as const satisfies Record<Refused["reason"], string>

async function failure(response: Response, reviewId: string): Promise<Error> {
  const body = await response.text()
  const refused = decodeRefused(body)
  if (response.status === 409 && refused._tag === "Some") {
    return new Error(`${reviewId}: ${refusals[refused.value.reason]}.`)
  }
  return new Error(body ? `${reviewId}: HTTP ${String(response.status)}: ${body}` : `${reviewId}: HTTP ${String(response.status)}.`)
}

export async function withdrawReview(request: ReviewChangeRequest, input: ReviewWithdrawInput) {
  const response = await request(`/api/reviews/${encodeURIComponent(input.review_id)}/withdrawal`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason: input.reason }),
  })
  if (response.status === 404) throw new Error(`${input.review_id}: ismeretlen tétel.`)
  if (!response.ok) throw await failure(response, input.review_id)
  decodeWithdraw(await response.json())
  return decodeResult({ content: [{ type: "text", text: "Tétel visszavonva." }] })
}
