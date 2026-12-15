import { useDesk } from "@/lib/desk-context"
import { DecisionsScreen } from "@/screens/decisions"
import { InboxScreen } from "@/screens/inbox"
import { ReviewScreen } from "@/screens/review"
import { SubmissionsScreen } from "@/screens/submissions"
import { useReviewNavigation } from "./review-navigation"

export function AppScreens() {
  const { state } = useDesk()
  const { archived, openReview } = useReviewNavigation()

  switch (state.screen.name) {
    case "review": {
      const reviewId = state.screen.reviewId
      return (
        <ReviewScreen
          key={reviewId}
          reviewId={reviewId}
          {...(archived?.reviewId === reviewId ? { decisionId: archived.decisionId } : {})}
        />
      )
    }
    case "decisions":
      return <DecisionsScreen onOpenReview={openReview} />
    case "submissions":
      return <SubmissionsScreen />
    case "inbox":
      return <InboxScreen />
  }
}
