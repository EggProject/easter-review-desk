import { useReportDraft } from "@/components/review/leave-guard"
import { useRef, useState, type RefObject } from "react"
import { cn } from "cn"
import {
  BatchDecision,
  FrameDetail,
} from "@/components/review/batch/batch-detail"
import { BatchToolbar, FrameGrid } from "@/components/review/batch/batch-parts"
import { useBatchFrames } from "@/components/review/batch/use-batch-frames"
import { ReviewFrame } from "@/components/review/review-frame"
import { useMinWidth } from "@/hooks/use-min-width"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { canChangeFrame, nextOpenFrameId } from "@/lib/batch-view"
import { useDesk } from "@/lib/desk-context"
import type { BatchReview, Frame } from "@/lib/types"

function useBatchViewer(
  review: BatchReview,
  focus: RefObject<HTMLDivElement | null>
) {
  const { dispatch } = useDesk()
  const batch = useBatchFrames(review)
  const { frames, selected, waiting, marking } = batch
  const [editing, setEditing] = useState(false)
  useReportDraft(waiting && editing ? "draft" : null)
  const [note, setNote] = useState("")
  const canChange = canChangeFrame(marking, editing)
  function closeNote() {
    setEditing(false)
    setNote("")
  }
  function select(id: string) {
    batch.select(id)
    closeNote()
    focus.current?.focus()
  }
  function selectFromCard(id: string) {
    if (canChange) select(id)
  }
  function verdict(value: "ok" | "change") {
    if (!selected || !waiting || marking) return
    if (value === "ok" && !canChange) return
    if (value === "change" && !note.trim()) return
    const next = nextOpenFrameId(frames, selected.id)
    dispatch({
      type: "set-frame-verdict",
      reviewId: review.id,
      frameId: selected.id,
      verdict: value,
      ...(value === "change" ? { note } : {}),
    })
    select(next ?? selected.id)
  }
  function edit(frame: Frame | undefined = selected) {
    if (!frame || !waiting || marking || editing) return
    batch.select(frame.id)
    setNote(frame.note ?? "")
    setEditing(true)
  }
  return {
    ...batch,
    ...{ editing, note, setNote, select, verdict, edit },
    canChange,
    selectFromCard,
    setWidth: (value: number | "all") => {
      if (canChange) batch.setWidth(value)
    },
    setMarking: batch.setMarking,
    cancel: () => {
      closeNote()
      focus.current?.focus()
    },
  }
}

export function BatchScreen({ review }: { review: BatchReview }) {
  const focus = useRef<HTMLDivElement>(null)
  const viewer = useBatchViewer(review, focus)
  const wide = useMinWidth(900)
  function selectDecided(frame: Frame) {
    if (!viewer.canChange) return
    if (!viewer.frames.some((visible) => visible.id === frame.id))
      viewer.setWidth("all")
    viewer.select(frame.id)
    if (frame.verdict === "change") viewer.edit(frame)
  }
  function move(offset: number) {
    if (!viewer.selected || !viewer.canChange) return
    const index = viewer.frames.findIndex(
      (frame) => frame.id === viewer.selected?.id
    )
    const next = viewer.frames[index + offset]
    if (next) viewer.select(next.id)
  }
  useScreenKeys({
    ArrowRight: () => move(1),
    ArrowLeft: () => move(-1),
    a: () => viewer.verdict("ok"),
    x: () => viewer.edit(),
  })
  return (
    <ReviewFrame
      review={review}
      decisionSlot={
        viewer.waiting ? (
          <BatchDecision
            review={review}
            selectedId={viewer.selected?.id}
            selectionDisabled={!viewer.canChange}
            onSelect={selectDecided}
          />
        ) : undefined
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
        <BatchToolbar
          review={review}
          width={viewer.width}
          onWidth={viewer.setWidth}
          disabled={!viewer.canChange}
        />
        <BatchLayout
          review={review}
          viewer={viewer}
          wide={wide}
          focus={focus}
        />
      </div>
    </ReviewFrame>
  )
}

function BatchLayout({
  review,
  viewer,
  wide,
  focus,
}: {
  review: BatchReview
  viewer: ReturnType<typeof useBatchViewer>
  wide: boolean
  focus: RefObject<HTMLDivElement | null>
}) {
  const cancelMarkRef = useRef<(() => void) | null>(null)
  const cancel = viewer.marking
    ? () => cancelMarkRef.current?.()
    : viewer.cancel
  useScreenKeys(viewer.marking || viewer.editing ? { Escape: cancel } : {})
  const grid = (
    <FrameGrid
      frames={viewer.frames}
      selectedId={viewer.selected?.id}
      onSelect={viewer.selectFromCard}
      wide={wide}
      selectionDisabled={!viewer.canChange}
    />
  )
  const detail = (
    <div
      ref={focus}
      tabIndex={-1}
      className={cn("min-w-0", !wide && "order-first")}
    >
      {viewer.selected && (
        <FrameDetail
          review={review}
          frame={viewer.selected}
          waiting={viewer.waiting}
          editing={viewer.editing}
          marking={viewer.marking}
          onMarking={viewer.setMarking}
          cancelMarkRef={cancelMarkRef}
          note={viewer.note}
          onNote={viewer.setNote}
          onOk={() => viewer.verdict("ok")}
          onEdit={() => viewer.edit()}
          onSave={() => viewer.verdict("change")}
          onCancel={viewer.cancel}
        />
      )}
    </div>
  )
  return (
    <div
      className={cn(
        wide
          ? "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4"
          : "flex flex-col gap-4"
      )}
    >
      {grid}
      {detail}
    </div>
  )
}
