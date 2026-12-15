import type { ArrivalResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import type { Review } from "../types"

type ArrivalOutcome = typeof ArrivalResult.Type

export function notifyArrival(
  review: Pick<Review, "id" | "title" | "sessionId">
): ArrivalOutcome {
  if (!window.isSecureContext || typeof Notification === "undefined") {
    return {
      reviewId: review.id,
      notified: false,
      reason: "Notifications are unavailable.",
    }
  }
  if (Notification.permission !== "granted") {
    return {
      reviewId: review.id,
      notified: false,
      reason: Notification.permission === "denied"
        ? "Permission was denied."
        : "Permission was not requested.",
    }
  }
  new Notification(review.title, { body: review.sessionId })
  return { reviewId: review.id, notified: true }
}
