import type { DeskState, Submission } from "./types"

export function submissionGroups(submissions: Submission[]) {
  const sorted = [...submissions].sort(
    (a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt)
  )
  return {
    unassigned: sorted.filter(
      (item) => item.sessionId === undefined && item.issueKey === undefined
    ),
    assigned: sorted.filter(
      (item) => item.sessionId !== undefined || item.issueKey !== undefined
    ),
  }
}

export function unassignedCount(state: DeskState): number {
  return submissionGroups(state.submissions).unassigned.length
}

export function assignmentParts(
  state: DeskState,
  submission: Pick<Submission, "sessionId" | "issueKey">
): string[] {
  const session = state.sessions.find(
    (item) => item.id === submission.sessionId
  )
  const issue = state.issues.find((item) => item.key === submission.issueKey)
  return [session?.name, issue && `${issue.key} · ${issue.title}`].filter(
    (part): part is string => part !== undefined
  )
}

export function assignmentLabel(
  state: DeskState,
  submission: Pick<Submission, "sessionId" | "issueKey">
): string {
  return assignmentParts(state, submission).join(", ")
}
