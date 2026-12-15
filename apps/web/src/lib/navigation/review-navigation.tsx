import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { useLeaveGuard } from "@/components/review/leave-guard"
import { useDesk } from "@/lib/desk-context"

type ArchivedDecision = {
  readonly reviewId: string
  readonly decisionId: string
}

type ReviewNavigationValue = {
  readonly archived: ArchivedDecision | undefined
  readonly openReview: (reviewId: string, decisionId: string) => void
}

const ReviewNavigationContext = createContext<ReviewNavigationValue | null>(null)

export function ReviewNavigationProvider({ children }: { children: ReactNode }) {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const [archived, setArchived] = useState<ArchivedDecision>()

  useEffect(() => {
    if (
      archived !== undefined &&
      (state.screen.name !== "review" || state.screen.reviewId !== archived.reviewId)
    ) {
      setArchived(undefined)
    }
  }, [archived, state.screen])

  function openReview(reviewId: string, decisionId: string) {
    openScreen({ name: "review", reviewId }, () => {
      setArchived({ reviewId, decisionId })
    })
  }

  const active =
    archived !== undefined &&
    state.screen.name === "review" &&
    state.screen.reviewId === archived.reviewId
      ? archived
      : undefined

  return (
    <ReviewNavigationContext.Provider value={{ archived: active, openReview }}>
      {children}
    </ReviewNavigationContext.Provider>
  )
}

export function useReviewNavigation() {
  const context = useContext(ReviewNavigationContext)
  if (!context) throw new Error("Review navigation provider is missing")
  return context
}
