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

const decodeSubmission = Schema.decodeUnknownSync(Schema.fromJsonString(Submission))
const encodeAssignment = Schema.encodeSync(AssignmentRequest)
const decodeAssignmentRefused = Schema.decodeUnknownOption(Schema.fromJsonString(SubmissionAssignmentRefused))
const assignmentFailed = "A hozzárendelés nem mentődött."

export async function assignSubmission(
  id: string,
  assignment: typeof AssignmentRequest.Type
): Promise<Submission> {
  let message = assignmentFailed
  try {
    const response = await fetch(`/api/submissions/${encodeURIComponent(id)}/assignment`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(encodeAssignment(assignment)),
    })
    if (response.ok) return decodeSubmission(await response.text())
    if (response.status === 404) message = "A beküldés nem található."
    if (response.status === 409 && Option.isSome(decodeAssignmentRefused(await response.text())))
      message = "A beküldést már hozzárendelték."
  } catch (cause) {
    throw new Error(assignmentFailed, { cause })
  }
  throw new Error(message)
}
