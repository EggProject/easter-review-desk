import type { DeskState } from "./types"

export function unassignedCount(state: DeskState): number {
  return state.submissions.filter(
    (item) => item.sessionId === undefined && item.issueKey === undefined
  ).length
}
