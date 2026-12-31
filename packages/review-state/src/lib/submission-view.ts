import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { AssignmentRequest } from "@easter-review-desk/http-contract/submissions/requests"
import { Schema } from "effect"
import { responseError } from "./response-error.ts"
import type { DeskState } from "./types.ts"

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

export async function assignSubmission(
  id: string,
  assignment: typeof AssignmentRequest.Type
): Promise<Submission> {
  const response = await fetch(submissionsRoutes.assign.replace(":submissionId", encodeURIComponent(id)), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(encodeAssignment(assignment)),
  })
  if (!response.ok) throw await responseError(response)
  return decodeSubmission(await response.text())
}
