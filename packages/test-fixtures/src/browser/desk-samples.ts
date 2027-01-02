import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Snapshot } from "@easter-review-desk/review-state/review-state"
import {
  reviewExampleImage, reviewExampleIssueKey, reviewExampleNow, reviewExampleQueue,
  reviewExampleReview, reviewExampleSnapshot,
} from "./review-decisions.ts"

const previous = "2025-12-31T23:45:00.000Z"
const decision: Decision = {
  id: "D-0001", reviewId: "archive-checkout", reviewTitle: "Payment summary",
  issueKey: reviewExampleIssueKey, sessionId: reviewExampleReview.sessionId,
  at: reviewExampleNow, outcome: "accepted-with-changes", optionId: "compact",
  optionLabel: "Compact layout", note: "Keep the summary visible",
}

export const decisionComparison = {
  decision,
  round: {
    n: 1, kind: "single", question: reviewExampleReview.question,
    options: reviewExampleReview.options, markers: [],
  },
} as const

export const deskComparison: Snapshot = {
  ...reviewExampleSnapshot,
  reviews: [
    ...reviewExampleQueue,
    { ...reviewExampleReview, id: "awaiting-update", title: "Shipping method", status: "waiting-agent" },
  ],
  decisions: [
    decision,
    { ...decision, id: "D-0002", reviewId: "archive-delivery", reviewTitle: "Delivery date",
      at: previous, outcome: "accepted", optionId: "full", optionLabel: "Full layout", note: "" },
  ],
  submissions: [
    {
      id: "address", pageUrl: "https://example.test/address", pageTitle: "Delivery address",
      sentAt: previous, issueKey: reviewExampleIssueKey, marks: [],
    },
    {
      id: "cart", pageUrl: "https://example.test/cart", pageTitle: "Shopping cart",
      sentAt: reviewExampleNow, marks: [{
        note: "Move the total",
        picture: { src: reviewExampleImage, width: 640, height: 360, x: 0.25, y: 0.5, w: 0.125, h: 0.25 },
      }],
    },
  ],
  sessions: [{ id: reviewExampleReview.sessionId, folder: "Checkout" }],
}
