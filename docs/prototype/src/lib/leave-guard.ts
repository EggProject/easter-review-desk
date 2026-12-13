export type GuardState = "free" | "draft"
/**
 * What a component holds half-written. A "draft" locks the controls around it until it is saved or
 * dropped. A "note" is typed next to the buttons that send it, so it locks nothing. Both ask before
 * the screen changes.
 */
export type DraftReport = "draft" | "note" | null

/** A window over the screen closes without changing the screen, so a note stays where it was typed. */
export type LeaveFrom = "screen" | "window"

export function leaveResult(
  reports: Iterable<DraftReport>,
  from: LeaveFrom
): "go" | "ask" {
  const lost = Array.from(reports).some((report) =>
    from === "screen" ? report !== null : report === "draft"
  )
  return lost ? "ask" : "go"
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
