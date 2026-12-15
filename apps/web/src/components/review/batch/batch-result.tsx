import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react"
import { Schema } from "effect"
import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { Frame } from "@easter-review-desk-mcp/contract/domain/media"
import type { BatchResultRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { write } from "@/components/review/batch/batch-detail"
import { useLeaveGuard } from "@/components/review/leave-guard"
import { refusalError } from "@/components/review/refusal-error"
import { screenAfterDecision } from "@/components/review/use-record-decision"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { batchProgress, type BatchReview } from "@/lib/batch-view"
import { useDesk } from "@/lib/desk-context"
import type { DeskState, Screen } from "@/lib/types"
import { BatchProgress } from "./batch-parts"
import { DecidedFrames } from "./decided-frames"

const decodeFrame = Schema.decodeUnknownSync(Frame)
const decodeDecision = Schema.decodeUnknownSync(Decision)

type CloseTarget = {
  state: DeskState
  openScreen: (screen: Screen, before?: () => void) => void
  onFinish: (decision: Decision) => void
}

const pendingCloses = new Set<string>()
const closeListeners = new Set<() => void>()
const activeCloseTargets = new Map<string, RefObject<CloseTarget>>()

function notifyCloseListeners() {
  closeListeners.forEach((listener) => {
    listener()
  })
}

function subscribeClose(listener: () => void) {
  closeListeners.add(listener)
  return () => {
    closeListeners.delete(listener)
  }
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
  const [accepting, setAccepting] = useState(false)
  const acceptingRef = useRef(false)
  const closing = useSyncExternalStore(
    subscribeClose,
    () => pendingCloses.has(review.id),
    () => pendingCloses.has(review.id)
  )
  const busy = accepting || closing
  const { open, ok, change } = batchProgress(review)

  const targetRef = useRef<CloseTarget>({ state, openScreen, onFinish })
  targetRef.current = { state, openScreen, onFinish }

  useEffect(() => {
    activeCloseTargets.set(review.id, targetRef)
    return () => {
      if (activeCloseTargets.get(review.id) === targetRef) {
        activeCloseTargets.delete(review.id)
      }
    }
  }, [review.id])

  useEffect(() => {
    onBusyChange?.(busy)
    return () => {
      onBusyChange?.(false)
    }
  }, [busy, onBusyChange])

  // Only bulk approval reports a draft; a pending close is not discardable so leaving is allowed.
  useEffect(() => {
    store.report(reportId, accepting ? "draft" : null)
    return () => {
      store.report(reportId, null)
    }
  }, [store, reportId, accepting])

  async function acceptRemaining() {
    if (acceptingRef.current || pendingCloses.has(review.id) || guardState !== "free") return
    const remaining = review.frames.filter((frame) => !frame.verdict)
    if (!remaining.length) return
    acceptingRef.current = true
    setAccepting(true)
    onBusyChange?.(true)
    const updated: Frame[] = []
    try {
      const payload: BatchResultRequest = { verdict: "ok" }
      for (const frame of remaining) {
        const path = `/api/reviews/${encodeURIComponent(review.id)}/frames/${encodeURIComponent(frame.id)}`
        updated.push(decodeFrame(await write(path, "PATCH", "decision", payload)))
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
      acceptingRef.current = false
      setAccepting(false)
    }
  }

  async function finish() {
    if (
      acceptingRef.current ||
      pendingCloses.has(review.id) ||
      open > 0 ||
      guardState !== "free"
    )
      return
    pendingCloses.add(review.id)
    notifyCloseListeners()
    onBusyChange?.(true)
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
      pendingCloses.delete(review.id)
      notifyCloseListeners()
      applyDecision(decision)
      toast.add({
        title: "Döntés rögzítve",
        description: `${decision.id} · ${String(ok)} rendben, ${String(change)} változtatás kell`,
        type: "success",
      })
      const target = activeCloseTargets.get(review.id)?.current
      if (target) {
        target.onFinish(decision)
        target.openScreen(screenAfterDecision(target.state, review.id))
      }
    } catch (error: unknown) {
      console.error("Could not record the decision", error)
      toast.add({
        title: "A döntés nem mentődött",
        description: error instanceof Error ? error.message : String(error),
        type: "error",
      })
    } finally {
      if (pendingCloses.delete(review.id)) {
        notifyCloseListeners()
      }
    }
  }

  const locked = guardState !== "free" || busy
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
        selectionDisabled={selectionDisabled || busy}
        onSelect={onSelect}
      />
    </div>
  )
}
