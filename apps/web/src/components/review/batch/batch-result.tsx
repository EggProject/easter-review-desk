import { useEffect, useId, useRef, useState } from "react"
import { Predicate, Schema } from "effect"
import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { Frame } from "@easter-review-desk-mcp/contract/domain/media"
import type { BatchResultRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { useLeaveGuard } from "@/components/review/leave-guard"
import { refusalError } from "@/components/review/refusal-error"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { batchProgress, type BatchReview } from "@/lib/batch-view"
import { useDesk } from "@/lib/desk-context"
import { sortReviews } from "@/lib/review-logic"
import type { DeskState, Screen } from "@/lib/types"
import { BatchProgress } from "./batch-parts"
import { DecidedFrames } from "./decided-frames"

const decodeFrame = Schema.decodeUnknownSync(Frame)
const decodeDecision = Schema.decodeUnknownSync(Decision)

async function frameError(response: Response): Promise<Error> {
  const text = await response.text()
  let detail: unknown
  try {
    detail = JSON.parse(text)
  } catch {
    detail = text
  }
  const message = Predicate.isObject(detail)
    ? detail.message ?? detail.reason
    : detail
  return new Error(
    Predicate.isString(message) && message ? message : String(response.status)
  )
}

function screenAfterDecision(state: DeskState, reviewId: string): Screen {
  const waiting = sortReviews(
    state.reviews.filter((review) => review.status === "waiting-user"),
    "oldest"
  )
  const index = waiting.findIndex((review) => review.id === reviewId)
  const id = waiting[index + 1]?.id ?? waiting[index - 1]?.id
  return id === undefined ? { name: "inbox" } : { name: "review", reviewId: id }
}

/** Controls bulk approval of remaining open frames, single batch close, and the reviewed frames list. */
export function BatchDecision({
  review,
  selectedId,
  selectionDisabled,
  onSelect,
  onAcceptRemaining,
  onFinish,
  onBusyChange,
}: {
  review: BatchReview
  selectedId?: string
  selectionDisabled: boolean
  onSelect: (frame: Frame) => void
  onAcceptRemaining: (frames: Frame[]) => void
  onFinish: (decision: Decision) => void
  onBusyChange?: (busy: boolean) => void
}) {
  const { state, applyDecision } = useDesk()
  const { state: guardState, store, openScreen } = useLeaveGuard()
  const reportId = useId()
  const [sending, setSending] = useState(false)
  const inFlight = useRef(false)
  const { open, ok, change } = batchProgress(review)

  useEffect(() => {
    store.report(reportId, sending ? "draft" : null)
    return () => {
      store.report(reportId, null)
    }
  }, [store, reportId, sending])

  function setBusy(next: boolean) {
    inFlight.current = next
    setSending(next)
    onBusyChange?.(next)
  }

  async function acceptRemaining() {
    if (inFlight.current || guardState !== "free") return
    const remaining = review.frames.filter((frame) => !frame.verdict)
    if (!remaining.length) return
    setBusy(true)
    const updated: Frame[] = []
    try {
      const payload: BatchResultRequest = { verdict: "ok" }
      for (const frame of remaining) {
        const response = await fetch(
          `/api/reviews/${encodeURIComponent(review.id)}/frames/${encodeURIComponent(frame.id)}`,
          {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          }
        )
        if (!response.ok) throw await frameError(response)
        const body: unknown = await response.json()
        updated.push(decodeFrame(body))
      }
      onAcceptRemaining(updated)
    } catch (error: unknown) {
      if (updated.length > 0) onAcceptRemaining(updated)
      toast.add({
        title: "Nem sikerült menteni",
        description: error instanceof Error ? error.message : String(error),
        type: "error",
      })
    } finally {
      setBusy(false)
    }
  }

  async function finish() {
    if (inFlight.current || open > 0 || guardState !== "free") return
    setBusy(true)
    try {
      const response = await fetch(
        `/api/reviews/${encodeURIComponent(review.id)}/frames/finish`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
        }
      )
      if (!response.ok) throw await refusalError("decision", response)
      const body: unknown = await response.json()
      const decision = decodeDecision(body)
      // Clear the in-flight guard before leaving so screenAfterDecision does not prompt.
      store.report(reportId, null)
      applyDecision(decision)
      onFinish(decision)
      toast.add({
        title: "Döntés rögzítve",
        description: `${decision.id} · ${String(ok)} rendben, ${String(change)} változtatás kell`,
        type: "success",
      })
      openScreen(screenAfterDecision(state, review.id))
    } catch (error: unknown) {
      console.error("Could not record the decision", error)
      toast.add({
        title: "A döntés nem mentődött",
        description: error instanceof Error ? error.message : String(error),
        type: "error",
      })
    } finally {
      setBusy(false)
    }
  }

  const locked = guardState !== "free" || sending
  return (
    <div className="flex flex-col gap-3">
      <BatchProgress review={review} />
      <Button
        variant="outline"
        disabled={!open || locked}
        focusableWhenDisabled
        className="aria-disabled:opacity-50"
        onClick={() => {
          void acceptRemaining()
        }}
      >
        A többi rendben
      </Button>
      <p>{String(open)} kép vár átnézésre</p>
      <Button
        disabled={open > 0 || locked}
        onClick={() => {
          void finish()
        }}
      >
        Lezárás
      </Button>
      <DecidedFrames
        review={review}
        selectedId={selectedId}
        selectionDisabled={selectionDisabled || sending}
        onSelect={onSelect}
      />
    </div>
  )
}
