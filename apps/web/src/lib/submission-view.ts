import { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { AssignmentRequest } from "@easter-review-desk-mcp/contract/http/submissions/requests"
import { SubmissionAssignmentRefused } from "@easter-review-desk-mcp/contract/http/submissions/responses"
import { Option, Schema } from "effect"
import type { DeskState } from "./types"

export function isAssigned(item: Submission): boolean {
  return item.sessionId !== undefined || item.issueKey !== undefined
}

export function unassignedCount(state: DeskState): number {
  return state.submissions.filter((item) => !isAssigned(item)).length
}

export function submissionGroups(submissions: readonly Submission[]) {
  const sorted = submissions.toSorted((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt))
  return {
    unassigned: sorted.filter((item) => !isAssigned(item)),
    assigned: sorted.filter(isAssigned),
  }
}

const decodeSubmission = Schema.decodeUnknownSync(Submission)
const encodeAssignment = Schema.encodeSync(AssignmentRequest)
const decodeAssignmentRefused = Schema.decodeUnknownOption(SubmissionAssignmentRefused)
const hasMessage = Schema.is(Schema.Struct({ message: Schema.String }))

export async function assignSubmission(
  id: string,
  assignment: typeof AssignmentRequest.Type
): Promise<Submission> {
  const response = await fetch(`/api/submissions/${encodeURIComponent(id)}/assignment`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(encodeAssignment(assignment)),
  })
  if (response.status === 404) throw new Error("A beküldés nem található.")
  const body: unknown = await response.json()
  if (response.ok) return decodeSubmission(body)
  if (response.status === 409 && Option.isSome(decodeAssignmentRefused(body)))
    throw new Error("A beküldést már hozzárendelték.")
  throw new Error(hasMessage(body) ? body.message : "A hozzárendelés nem mentődött.")
}
