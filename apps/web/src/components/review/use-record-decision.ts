import { Schema } from "effect"
import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import type { DecisionRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { toast } from "@/components/ui/toast"
import { useDesk } from "@/lib/desk-context"
import { sortReviews } from "@/lib/review-logic"
import type { DeskState, Screen } from "@/lib/types"

const decodeDecision = Schema.decodeUnknownSync(Decision)

async function postDecision(
  reviewId: string,
  request: DecisionRequest
): Promise<Decision> {
  const response = await fetch(
    `/api/reviews/${encodeURIComponent(reviewId)}/decisions`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    }
  )
  if (!response.ok)
    throw new Error(`The decision was refused: ${String(response.status)}`)
  const body: unknown = await response.json()
  return decodeDecision(body)
}

// The decided item still counts as waiting in the state read before the write, so its neighbour is
// the next item to open.
function screenAfterDecision(state: DeskState, reviewId: string): Screen {
  const waiting = sortReviews(
    state.reviews.filter((review) => review.status === "waiting-user"),
    "oldest"
  )
  const index = waiting.findIndex((review) => review.id === reviewId)
  const id = waiting[index + 1]?.id ?? waiting[index - 1]?.id
  return id === undefined ? { name: "inbox" } : { name: "review", reviewId: id }
}

export function useRecordDecision(
  reviewId: string
): (request: DecisionRequest, optionLabel: string) => void {
  const { state, openScreen } = useDesk()

  return (request, optionLabel) => {
    void postDecision(reviewId, request)
      .then((decision) => {
        toast.add({
          title: "Döntés rögzítve",
          description: `${decision.id} · ${optionLabel}`,
          type: "success",
        })
        openScreen(screenAfterDecision(state, reviewId))
      })
      .catch((error: unknown) => {
        console.error("Could not record the decision", error)
      })
  }
}
