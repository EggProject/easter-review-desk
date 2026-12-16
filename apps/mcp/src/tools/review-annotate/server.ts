import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Schema } from "effect"

export type ReviewChangeRequest = (path: string, init: RequestInit & { method: "GET" | "POST" }) => Promise<Response>

const decodeRefused = Schema.decodeUnknownOption(Schema.fromJsonString(Refused))

export async function failure(
  response: Response,
  prefix: string,
  refusals: Partial<Record<Refused["reason"], string>>,
): Promise<Error> {
  const body = await response.text()
  const refused = decodeRefused(body)
  const reason = response.status === 409 && refused._tag === "Some" ? refusals[refused.value.reason] : undefined
  if (reason !== undefined) return new Error(`${prefix}: ${reason}.`)
  return new Error(body ? `${prefix}: HTTP ${String(response.status)}: ${body}` : `${prefix}: HTTP ${String(response.status)}.`)
}
