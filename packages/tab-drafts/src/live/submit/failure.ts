import { SubmissionInputRefused } from "@easter-review-desk/http-contract/submissions/responses"
import type { DeskFailure } from "@easter-review-desk/extension-sign-in/desk-failure"
import { Option, Schema } from "effect"

const decodeRefusal = Schema.decodeUnknownOption(Schema.fromJsonString(SubmissionInputRefused))
export const connectionChanged = { _tag: "ConnectionChanged" } as const

export function submissionFailure(text: string, status: number): DeskFailure {
  const refusal = decodeRefusal(text)
  if (Option.isSome(refusal)) {
    const { _tag, reason } = refusal.value
    return { _tag, reason }
  }
  return { _tag: text === "" ? "SubmissionFailed" : "RequestFailed", status }
}
