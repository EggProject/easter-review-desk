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
import type { MarkerRect } from "@/components/review/marks/picture-mark-overlay"
import { frameChangeAction, nextOpenFrameId } from "@/lib/batch-view"
import { useDesk } from "@/lib/desk-context"
import { defaultMarkColor } from "@/lib/mark-colors"
import type { BatchReview, Frame, MarkColor } from "@/lib/types"

function useBatchViewer(
  review: BatchReview,
  focus: RefObject<HTMLDivElement | null>
) {
  const { dispatch } = useDesk()
  const batch = useBatchFrames(review)
  const { frames, selected, waiting } = batch
  const [editing, setEditing] = useState(false)
  useReportDraft(waiting && editing ? "draft" : null)
  const [note, setNote] = useState("")
  const [color, setColor] = useState<MarkColor>(defaultMarkColor)
  const [rect, setRect] = useState<MarkerRect | null>(null)
  const canChange = !editing
  function closeForm() {
    setEditing(false)
    setNote("")
    setColor(defaultMarkColor)
    setRect(null)
  }
  function select(id: string) {
    batch.select(id)
    closeForm()
    focus.current?.focus()
  }
  function selectFromCard(id: string) {
    if (canChange) select(id)
  }
  function accept() {
    if (!selected || !waiting || editing) return
    const next = nextOpenFrameId(frames, selected.id)
    dispatch({
      type: "set-frame-verdict",
      reviewId: review.id,
      frameId: selected.id,
      verdict: "ok",
    })
    select(next ?? selected.id)
  }
  function save() {
    if (!selected || !waiting || !editing) return
    const action = frameChangeAction(review.id, selected.id, {
      note,
      color,
      rect,
    })
    if (!action) return
    const next = nextOpenFrameId(frames, selected.id)
    dispatch(action)
    // A note on the whole picture finishes it. A frame may be one of several, so the picture stays.
    select(rect ? selected.id : (next ?? selected.id))
  }
  function edit(frame: Frame | undefined = selected) {
    if (!frame || !waiting || editing) return
    batch.select(frame.id)
    setNote(frame.note ?? "")
    setEditing(true)
  }
  return {
    ...batch,
    ...{ editing, note, setNote, color, setColor, rect, setRect },
    ...{ select, accept, save, edit },
    canChange,
    selectFromCard,
    setWidth: (value: number | "all") => {
      if (canChange) batch.setWidth(value)
    },
    cancel: () => {
      closeForm()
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
    a: viewer.accept,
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
  useScreenKeys(viewer.editing ? { Escape: viewer.cancel } : {})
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
          note={viewer.note}
          color={viewer.color}
          rect={viewer.rect}
          onNote={viewer.setNote}
          onColor={viewer.setColor}
          onDraw={viewer.setRect}
          onOk={viewer.accept}
          onEdit={() => viewer.edit()}
          onSave={viewer.save}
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
