export type GuardState = "free" | "draft"
export type DraftReport = Exclude<GuardState, "free"> | null

export function leaveResult(state: GuardState): "go" | "ask" {
  if (state === "draft") return "ask"
  return "go"
}

export function combineReports(reports: Iterable<DraftReport>): GuardState {
  const values = Array.from(reports)
  if (values.includes("draft")) return "draft"
  return "free"
}

/**
 * Where the focus returns when the person stays. A press outside a dialog has already moved the
 * focus to the page body by the time the question opens, so the element that had it last counts.
 */
export function focusToReturn<T>(
  active: T | null,
  body: T,
  last: T | null
): T | null {
  return active && active !== body ? active : last
}
