import { useLeaveGuard, useReportDraft } from "@/components/review/leave-guard"
import { useRef, useState, type RefObject } from "react"
import { cn } from "cn"
import {
  BatchDecision,
  FrameDetail,
} from "@/components/review/batch/batch-detail"
import { BatchToolbar, FrameGrid } from "@/components/review/batch/batch-parts"
import { OkQuestion } from "@/components/review/batch/ok-question"
import { useBatchFrames } from "@/components/review/batch/use-batch-frames"
import { useMarkEditing } from "@/components/review/marks/mark-editor"
import { ReviewFrame } from "@/components/review/review-frame"
import { useMaximized } from "@/components/review/review-maximized"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useWideLayout } from "@/hooks/use-min-width"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import type {
  MarkerRect,
  MarkPen,
} from "@/components/review/marks/picture-mark-overlay"
import {
  batchChrome,
  nextOpenFrameId,
  okQuestion,
  openFrames,
  ownWork,
} from "@/lib/batch-view"
import { useDesk } from "@/lib/desk-context"
import { defaultMarkColor } from "@/lib/mark-colors"
import type { BatchReview, Frame } from "@/lib/types"

const startPen: MarkPen = { color: defaultMarkColor, shape: "rect" }

function useBatchViewer(
  review: BatchReview,
  focus: RefObject<HTMLDivElement | null>
) {
  const { dispatch } = useDesk()
  const guard = useLeaveGuard()
  const batch = useBatchFrames(review)
  const { frames, selected, waiting } = batch
  const [editing, setEditing] = useState(false)
  useReportDraft(waiting && editing ? "draft" : null)
  const [note, setNote] = useState("")
  const [pen, setPen] = useState(startPen)
  const [rect, setRect] = useState<MarkerRect | null>(null)
  // The text stays while the question closes, after its answer has already deleted what it names.
  const [ask, setAsk] = useState({ open: false, question: "" })
  // A half-written mark, note or edit anywhere on the screen keeps its picture in the editor.
  const canChange = guard.state === "free"
  function closeForm() {
    setEditing(false)
    setNote("")
    setPen(startPen)
    setRect(null)
  }
  function select(id: string) {
    batch.select(id)
    closeForm()
    focus.current?.focus()
  }
  function markFine() {
    if (!selected) return
    const next = nextOpenFrameId(frames, selected.id)
    dispatch({
      type: "set-frame-verdict",
      reviewId: review.id,
      frameId: selected.id,
      verdict: "ok",
    })
    select(next ?? selected.id)
  }
  function accept() {
    if (!selected || !waiting || !canChange) return
    const question = okQuestion(ownWork(review, selected.id))
    if (question) setAsk({ open: true, question })
    else markFine()
  }
  function save() {
    if (!selected || !waiting || !editing || !rect || !note.trim()) return
    dispatch({
      type: "add-marker",
      reviewId: review.id,
      marker: { ...rect, ...pen, note, frameId: selected.id },
    })
    closeForm()
    focus.current?.focus()
  }
  return {
    ...batch,
    ...{ editing, note, setNote, pen, setPen, rect, setRect },
    ...{ select, accept, save, ask },
    closeAsk: () => setAsk((current) => ({ ...current, open: false })),
    confirmAsk: () => {
      setAsk((current) => ({ ...current, open: false }))
      markFine()
    },
    list: openFrames(frames, selected?.id),
    canChange,
    edit: () => {
      if (selected && waiting && !editing) setEditing(true)
    },
    selectFromCard: (id: string) => {
      if (canChange) select(id)
    },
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
  const wide = useWideLayout()
  function selectDecided(frame: Frame) {
    if (!viewer.canChange) return
    if (!viewer.frames.some((visible) => visible.id === frame.id))
      viewer.setWidth("all")
    viewer.select(frame.id)
  }
  function move(offset: number) {
    if (!viewer.selected || !viewer.canChange) return
    const index = viewer.list.findIndex(
      (frame) => frame.id === viewer.selected?.id
    )
    const next = viewer.list[index + offset]
    if (next) viewer.select(next.id)
  }
  useScreenKeys({
    ArrowRight: () => move(1),
    ArrowLeft: () => move(-1),
    a: viewer.accept,
    x: viewer.edit,
  })
  return (
    <ReviewFrame
      review={review}
      ownScroll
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
      <BatchLayout review={review} viewer={viewer} wide={wide} focus={focus} />
      <OkQuestion
        open={viewer.ask.open}
        question={viewer.ask.question}
        focusAfter={() => focus.current}
        onClose={viewer.closeAsk}
        onConfirm={viewer.confirmAsk}
      />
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
  // Held here and not in the list: the list is made anew for every picture, and a key handler added that late would act after the screen's own Escape.
  const markEditing = useMarkEditing()
  const chrome = batchChrome(useMaximized())
  const columns = wide && chrome.list
  const grid = (
    <FrameGrid
      frames={viewer.list}
      selectedId={viewer.selected?.id}
      onSelect={viewer.selectFromCard}
      wide={wide}
      selectionDisabled={!viewer.canChange}
    />
  )
  const detail = (
    <ScrollArea
      className={cn(
        "min-w-0",
        columns && "h-full",
        wide && !chrome.list && "min-h-0 flex-1",
        !wide && "order-first"
      )}
    >
      <div
        ref={focus}
        tabIndex={-1}
        data-batch-detail
        className="min-w-0 p-1 pr-3 outline-none"
      >
        {viewer.selected && (
          <FrameDetail
            review={review}
            frame={viewer.selected}
            waiting={viewer.waiting}
            locked={!viewer.canChange}
            editing={viewer.editing}
            note={viewer.note}
            pen={viewer.pen}
            rect={viewer.rect}
            markEditing={markEditing}
            onNote={viewer.setNote}
            onPen={viewer.setPen}
            onDraw={viewer.setRect}
            onOk={viewer.accept}
            onEdit={viewer.edit}
            onSave={viewer.save}
            onCancel={viewer.cancel}
          />
        )}
      </div>
    </ScrollArea>
  )
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
      {chrome.toolbar && (
        <BatchToolbar
          review={review}
          width={viewer.width}
          onWidth={viewer.setWidth}
          disabled={!viewer.canChange}
        />
      )}
      <div
        className={cn(
          columns
            ? "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,2fr)] grid-rows-[minmax(0,1fr)] gap-4"
            : "flex flex-col gap-4",
          wide && !chrome.list && "min-h-0 flex-1"
        )}
      >
        {chrome.list && grid}
        {detail}
      </div>
    </div>
  )
}
