import { useEffect, useId, useRef, useState } from "react"
import { Option, Schema } from "effect"
import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import type { DecisionRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { useLeaveGuard } from "@/components/review/leave-guard"
import { toast } from "@/components/ui/toast"
import { useDesk } from "@/lib/desk-context"
import { sortReviews } from "@/lib/review-logic"
import type { DeskState, Screen } from "@/lib/types"

const decodeDecision = Schema.decodeUnknownSync(Decision)
const decodeRefused = Schema.decodeUnknownOption(
  Schema.fromJsonString(Refused)
)

export async function refusalError(
  subject: "decision" | "comment",
  response: Response
): Promise<Error> {
  const refused = decodeRefused(await response.text())
  const reason = Option.isSome(refused) ? refused.value.reason : undefined
  const detail =
    reason === undefined
      ? String(response.status)
      : `${reason} (${String(response.status)})`
  return new Error(`The ${subject} was refused: ${detail}`)
}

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
  if (!response.ok) throw await refusalError("decision", response)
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
  reviewId: string,
  note: string
): {
  record: (request: DecisionRequest, optionLabel: string) => void
  sending: boolean
} {
  const { state, applyDecision } = useDesk()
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

  function record(request: DecisionRequest, optionLabel: string) {
    if (inFlight.current) return
    inFlight.current = true
    setSending(true)
    void postDecision(reviewId, request)
      .then((decision) => {
        // The write saved the note, so the leave guard asks only about what the write left behind.
        store.report(noteReport, null)
        applyDecision(decision)
        toast.add({
          title: "Döntés rögzítve",
          description: `${decision.id} · ${optionLabel}`,
          type: "success",
        })
        openScreen(screenAfterDecision(state, reviewId))
      })
      .catch((error: unknown) => {
        console.error("Could not record the decision", error)
        toast.add({
          title: "A döntés nem mentődött",
          description: error instanceof Error ? error.message : String(error),
          type: "error",
        })
      })
      .finally(() => {
        inFlight.current = false
        setSending(false)
      })
  }

  return { record, sending }
}
