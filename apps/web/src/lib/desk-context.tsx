import { createContext, useContext, useState, type ReactNode } from "react"
import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import type {
  Comment,
  ReviewStatus,
} from "@easter-review-desk-mcp/contract/domain/review"
import type { DeskState, Screen } from "./types"

const DeskContext = createContext<{
  state: DeskState
  openScreen: (screen: Screen, onOpen?: () => void) => void
  applyDecision: (decision: Decision) => void
  addComment: (reviewId: string, comment: Comment) => void
} | null>(null)

// The server moves the item to the same status when it records the decision.
function statusAfterDecision(decision: Decision): ReviewStatus {
  return decision.outcome === "accepted" ? "decided" : "waiting-agent"
}

export function DeskProvider({
  children,
  initialState,
}: {
  children: ReactNode
  initialState: DeskState
}) {
  const [state, setState] = useState(initialState)
  function openScreen(screen: Screen, onOpen?: () => void) {
    setState((current) => ({ ...current, screen }))
    onOpen?.()
  }
  function applyDecision(decision: Decision) {
    setState((current) => ({
      ...current,
      reviews: current.reviews.map((review) =>
        review.id === decision.reviewId
          ? {
              ...review,
              status: statusAfterDecision(decision),
              decisionId: decision.id,
            }
          : review
      ),
      decisions: [decision, ...current.decisions],
    }))
  }
  function addComment(reviewId: string, comment: Comment) {
    setState((current) => ({
      ...current,
      reviews: current.reviews.map((review) =>
        review.id === reviewId
          ? { ...review, comments: [...review.comments, comment] }
          : review
      ),
    }))
  }
  return (
    <DeskContext.Provider
      value={{ state, openScreen, applyDecision, addComment }}
    >
      {children}
    </DeskContext.Provider>
  )
}

export function useDesk() {
  const context = useContext(DeskContext)
  if (!context) throw new Error("useDesk must be used within DeskProvider")
  return context
}
