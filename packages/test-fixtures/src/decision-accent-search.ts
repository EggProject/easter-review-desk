const context = {
  issueKey: "SHOP-101", outcome: "accepted", optionLabel: "", note: "Mehet.", at: "2026-01-03T12:00:00.000Z",
} as const

export const accentDecision = {
  ...context, id: "D-PRICE", reviewId: "review-price", reviewTitle: "Ár", sessionId: "session-two",
}
export const accentControl = {
  ...context, id: "D-CONTROL", reviewId: "review-color", reviewTitle: "Szín", sessionId: "session-one",
}
export const accentQueries = ["ar", "AR"]
