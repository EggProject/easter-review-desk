import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"

export const at = "2026-01-03T12:00:00.000Z"
export const earlier = "2026-01-02T12:00:00.000Z"
export const pendingId = "review-pending"
export const decidedId = "review-decided"
export const pendingNote = "Miért került lejjebb?"
export const matchedDecision = {
  id: "decision-match", reviewId: decidedId, sessionId: "session-two", reviewTitle: "Kártya elrendezése",
  issueKey: "SHOP-101", outcome: "accepted", optionId: "b", optionLabel: "Kiemelés", note: "Mehet.", at,
} satisfies Decision
export const matchPage = "Termékkártya"
export const matchingQuery = {
  text: "kartya", issue: matchedDecision.issueKey, outcome: matchedDecision.outcome, from: at, to: at,
}

export const otherDecisions = [
  { ...matchedDecision, id: "decision-other-issue", reviewId: "review-other-issue", sessionId: "session-one", issueKey: "SHOP-102" },
  { ...matchedDecision, id: "decision-earlier", reviewId: "review-earlier", at: earlier, outcome: "rejected" },
] satisfies readonly Decision[]

export const textItem = {
  kind: "text", sessionId: "session-one", issueKey: "SHOP-101", page: "Kezdőlap",
  title: "Gomb elrendezése", question: "Megfelel?", tags: ["layout"],
  before: { label: "Before", text: "Original text" },
  after: { label: "After", text: "Updated text" },
} satisfies UploadMeta
