export type GuardState = "free" | "draft" | "saving"
export type DraftReport = Exclude<GuardState, "free"> | null

export function leaveResult(state: GuardState): "go" | "ask" | "wait" {
  if (state === "saving") return "wait"
  if (state === "draft") return "ask"
  return "go"
}

export function combineReports(reports: Iterable<DraftReport>): GuardState {
  const values = Array.from(reports)
  if (values.includes("saving")) return "saving"
  if (values.includes("draft")) return "draft"
  return "free"
}
