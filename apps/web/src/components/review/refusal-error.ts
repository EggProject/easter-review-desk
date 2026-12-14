import { Option, Schema } from "effect"
import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"

const decodeRefused = Schema.decodeUnknownOption(
  Schema.fromJsonString(Refused)
)

export async function refusalError(
  subject: "decision" | "comment",
  response: Response
): Promise<Error> {
  const refused = decodeRefused(await response.text())
  const reason = Option.isSome(refused) ? refused.value.reason : undefined
  const detail =
    reason === undefined
      ? String(response.status)
      : `${reason} (${String(response.status)})`
  return new Error(`The ${subject} was refused: ${detail}`)
}
