import { useLeaveGuard } from "@easter-review-desk/review-state/review-state"
import { DecisionsScreen } from "../src/screens/decisions"

export function ReferenceDeskDecisions() {
  const { openScreen } = useLeaveGuard()
  return <DecisionsScreen onOpenReview={(reviewId, decisionId) => {
    openScreen({ name: "review", reviewId, decisionId })
  }} />
}
