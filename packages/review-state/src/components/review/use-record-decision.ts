import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { useEffect, useId, useRef, useState } from "react"
import { Schema } from "effect"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { DecisionRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { useLeaveGuard } from "./leave-guard.ts"
import { useDesk } from "../../lib/desk-context.ts"
import { sortReviews } from "../../lib/review-logic.ts"
import type { DeskState, Screen } from "../../lib/types.ts"
import { responseError } from "../../lib/response-error.ts"

const decodeDecision = Schema.decodeUnknownSync(Decision)

async function postDecision(
  reviewId: string,
  request: DecisionRequest
): Promise<Decision> {
  const response = await fetch(
    reviewsRoutes.decide.replace(":reviewId", encodeURIComponent(reviewId)),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    }
  )
  if (!response.ok) throw await responseError(response)
  const body: unknown = await response.json()
  return decodeDecision(body)
}

// The decided item still counts as waiting in the state read before the write, so its neighbour is
// the next item to open.
export function screenAfterDecision(state: DeskState, reviewId: string): Screen {
  const waiting = sortReviews(
    state.reviews.filter((review) => review.status === "waiting-user"),
    "oldest"
  )
  const index = waiting.findIndex((review) => review.id === reviewId)
  const id = waiting[index + 1]?.id ?? waiting[index - 1]?.id
  return id === undefined ? { name: "inbox" } : { name: "review", reviewId: id }
}

export function useRecordDecision(
  reviewId: string,
  note: string
): {
  record: (request: DecisionRequest) => void
  sending: boolean
} {
  const { state, applyDecision, feedback } = useDesk()
  const { store, openScreen } = useLeaveGuard()
  const noteReport = useId()
  const [sending, setSending] = useState(false)
  const inFlight = useRef(false)
  // The buttons under the field send this note, so until they do, a screen change would lose it.
  useEffect(() => {
    store.report(noteReport, note.trim() ? "note" : null)
    return () => {
      store.report(noteReport, null)
    }
  }, [store, noteReport, note])

  function record(request: DecisionRequest) {
    if (inFlight.current) return
    inFlight.current = true
    setSending(true)
    void postDecision(reviewId, request)
      .then((decision) => {
        // The write saved the note, so the leave guard asks only about what the write left behind.
        store.report(noteReport, null)
        applyDecision(decision)
        feedback.decisionSaved(decision)
        openScreen(screenAfterDecision(state, reviewId))
      })
      .catch((error: unknown) => {
        console.error("Could not record the decision", error)
        feedback.decisionFailed(error)
      })
      .finally(() => {
        inFlight.current = false
        setSending(false)
      })
  }

  return { record, sending }
}
