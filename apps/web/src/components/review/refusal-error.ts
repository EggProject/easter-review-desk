import { Option, Schema } from "effect"
import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"

const decodeRefused = Schema.decodeUnknownOption(Schema.fromJsonString(Refused))

const subjects = {
  decision: "A döntést",
  comment: "A megjegyzést",
  mark: "A jelölést",
  "mark-delete": "A jelölés törlését",
} as const

export type RefusalSubject = keyof typeof subjects

export async function refusalError(
  subject: RefusalSubject,
  response: Response
): Promise<Error> {
  const body = decodeRefused(await response.text())
  const reason = Option.isSome(body) ? body.value.reason : undefined
  const status = String(response.status)
  return new Error(
    reason === undefined
      ? `${subjects[subject]} a szerver elutasította (${status})`
      : `${subjects[subject]} a szerver elutasította: ${reason} (${status})`
  )
}
