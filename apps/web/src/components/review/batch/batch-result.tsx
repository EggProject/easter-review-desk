import { Fragment } from "react"
import { Trans, useTranslation } from "@easter-review-desk/i18n/runtime"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from "react"
import { Schema } from "effect"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import type { BatchResultRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { decisionReceipt } from "@/components/decisions/decision-text"
import { write } from "@/components/review/batch/batch-detail"
import { useLeaveGuard } from "@easter-review-desk/review-state/components/review/leave-guard"
import { screenAfterDecision } from "@easter-review-desk/review-state/components/review/use-record-decision"
import { Button } from "@/components/ui/button"
import { batchNoResponse, errorText, toastTitle } from "@easter-review-desk/review-state/lib/feedback"
import { toast } from "@/components/ui/toast"
import { batchProgress, type BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { subscribeReconnectSnapshots } from "@easter-review-desk/review-state/lib/remote/desk-events"
import type { Screen } from "@easter-review-desk/review-state/lib/types"
import { BatchProgress } from "./batch-parts"
import { DecidedFrames } from "./decided-frames"

const decodeFrame = Schema.decodeUnknownSync(Frame)
const decodeDecision = Schema.decodeUnknownSync(Decision)

type CloseTarget = {
  openScreen: (screen: Screen, before?: () => void) => void
  onFinish: (decision: Decision) => void
  acceptRemaining: (frames: Frame[]) => void
}

const pendingCloses = new Map<string, symbol>()
const closeListeners = new Set<() => void>()
const activeCloseTargets = new Map<string, RefObject<CloseTarget | null>>()

function beginPending(reviewId: string) {
  const request = Symbol()
  const isCurrent = () => pendingCloses.get(reviewId) === request

  function release() {
    unsubscribe()
    if (!isCurrent()) return
    pendingCloses.delete(reviewId)
    notifyCloseListeners()
  }

  const unsubscribe = subscribeReconnectSnapshots(() => {
    release()
    toast.add({
      title: toastTitle("noResponse"),
      description: batchNoResponse(),
      type: "error",
    })
  })
  pendingCloses.set(reviewId, request)
  notifyCloseListeners()
  return { isCurrent, release }
}

/** Keeps the pending close target reachable while its series screen is mounted. */
export function useCloseTarget(reviewId: string, target: CloseTarget | null) {
  const targetRef = useRef<CloseTarget | null>(target)
  const registered = target !== null
  useLayoutEffect(() => {
    targetRef.current = target
  })
  useLayoutEffect(() => {
    if (!registered) return
    activeCloseTargets.set(reviewId, targetRef)
    return () => {
      if (activeCloseTargets.get(reviewId) === targetRef) {
        activeCloseTargets.delete(reviewId)
      }
    }
  }, [reviewId, registered])
}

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
  onBusyChange,
}: {
  review: BatchReview
  selectedId?: string
  selectionDisabled: boolean
  onSelect: (frame: Frame) => void
  onBusyChange?: (busy: boolean) => void
}) {
  const { t } = useTranslation("web")
  const { state, applyDecision } = useDesk()
  const { state: guardState } = useLeaveGuard()
  const busy = useSyncExternalStore(
    subscribeClose,
    () => pendingCloses.has(review.id)
  )
  const { open } = batchProgress(review)

  function applySavedFrames(frames: Frame[]) {
    activeCloseTargets.get(review.id)?.current?.acceptRemaining(frames)
  }

  useEffect(() => {
    onBusyChange?.(busy)
    return () => {
      onBusyChange?.(false)
    }
  }, [busy, onBusyChange])

  async function acceptRemaining() {
    if (pendingCloses.has(review.id) || guardState !== "free") return
    const remaining = review.frames.filter((frame) => !frame.verdict)
    if (!remaining.length) return
    const pending = beginPending(review.id)
    const updated: Frame[] = []
    try {
      const payload: BatchResultRequest = { verdict: "ok" }
      for (const frame of remaining) {
        const path = reviewsRoutes.setFrameResult
          .replace(":reviewId", encodeURIComponent(review.id))
          .replace(":frameId", encodeURIComponent(frame.id))
        const saved = decodeFrame(await write(path, "PATCH", payload))
        if (!pending.isCurrent()) {
          // The snapshot already accounts for writes acknowledged before the reconnect.
          applySavedFrames([saved])
          return
        }
        updated.push(saved)
      }
      applySavedFrames(updated)
    } catch (error: unknown) {
      if (!pending.isCurrent()) return
      if (updated.length > 0) applySavedFrames(updated)
      toast.add({
        title: toastTitle("saveFailed"),
        description: errorText(error),
        type: "error",
      })
    } finally {
      pending.release()
    }
  }

  async function finish() {
    if (
      pendingCloses.has(review.id) ||
      open > 0 ||
      guardState !== "free"
    )
      return
    const pending = beginPending(review.id)
    // The decision event can arrive before the answer and remove this series from the waiting order.
    const destination = screenAfterDecision(state, review.id)
    try {
      const decision = decodeDecision(
        await write(
          reviewsRoutes.finishBatch.replace(":reviewId", encodeURIComponent(review.id)),
          "POST"
        )
      )
      if (!pending.isCurrent()) return
      applyDecision(decision)
      toast.add({
        title: toastTitle("decisionSaved"),
        description: decisionReceipt(decision),
        type: "success",
      })
      const target = activeCloseTargets.get(review.id)?.current
      if (target) {
        target.onFinish(decision)
        target.openScreen(destination)
      }
    } catch (error: unknown) {
      console.error("Could not record the decision", error)
      if (!pending.isCurrent()) return
      toast.add({
        title: toastTitle("decisionFailed"),
        description: errorText(error),
        type: "error",
      })
    } finally {
      pending.release()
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
        {t("editors.batch.restOk")}
      </Button>
      <p><Trans ns="web" i18nKey="editors.batch.remaining" count={open} components={{ part: <Fragment /> }} /></p>
      <Button
        disabled={open > 0 || locked}
        onClick={() => {
          void finish()
        }}
      >
        {t("editors.batch.finish")}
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
