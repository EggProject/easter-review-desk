import { useRef, useState, type RefObject } from "react"
import {
  BatchDecision,
  FrameDetail,
} from "@/components/review/batch/batch-detail"
import { BatchToolbar, FrameGrid } from "@/components/review/batch/batch-parts"
import { ReviewFrame } from "@/components/review/review-frame"
import { useMinWidth } from "@/hooks/use-min-width"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { nextOpenFrameId, visibleFrames } from "@/lib/batch-view"
import { useDesk } from "@/lib/desk-context"
import type { BatchReview } from "@/lib/types"

function useBatchViewer(
  review: BatchReview,
  focus: RefObject<HTMLDivElement | null>
) {
  const { dispatch } = useDesk()
  const [width, setWidth] = useState<number | "all">("all")
  const [selectedId, setSelectedId] = useState<string>()
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState("")
  const frames = visibleFrames(review, width)
  const selected =
    frames.find((frame) => frame.id === selectedId) ??
    frames.find((frame) => !frame.verdict) ??
    frames[0]
  const waiting = review.status === "waiting-user"
  function close() {
    setEditing(false)
    setNote("")
  }
  function select(id: string) {
    setSelectedId(id)
    close()
    focus.current?.focus()
  }
  function verdict(value: "ok" | "change") {
    if (!selected || !waiting || (value === "change" && !note.trim())) return
    const next = nextOpenFrameId(frames, selected.id)
    dispatch({
      type: "set-frame-verdict",
      reviewId: review.id,
      frameId: selected.id,
      verdict: value,
      ...(value === "change" ? { note } : {}),
    })
    setSelectedId(next ?? selected.id)
    close()
    focus.current?.focus()
  }
  function edit() {
    if (!selected || !waiting) return
    setNote(selected.note ?? "")
    setEditing(true)
  }
  return {
    ...{ width, frames, selected, waiting, editing, note, setNote },
    setWidth: (value: number | "all") => {
      setWidth(value)
      close()
    },
    select,
    verdict,
    edit,
    cancel: () => {
      close()
      focus.current?.focus()
    },
  }
}

export function BatchScreen({ review }: { review: BatchReview }) {
  const focus = useRef<HTMLDivElement>(null)
  const viewer = useBatchViewer(review, focus)
  const wide = useMinWidth(900)
  function move(offset: number) {
    if (!viewer.waiting || !viewer.selected) return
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
    x: viewer.edit,
  })
  return (
    <ReviewFrame
      review={review}
      decisionSlot={
        viewer.waiting ? <BatchDecision review={review} /> : undefined
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
        <BatchToolbar
          review={review}
          width={viewer.width}
          onWidth={viewer.setWidth}
        />
        <BatchLayout viewer={viewer} wide={wide} focus={focus} />
      </div>
    </ReviewFrame>
  )
}

function BatchLayout({
  viewer,
  wide,
  focus,
}: {
  viewer: ReturnType<typeof useBatchViewer>
  wide: boolean
  focus: RefObject<HTMLDivElement | null>
}) {
  const grid = (
    <FrameGrid
      frames={viewer.frames}
      selectedId={viewer.selected?.id}
      onSelect={viewer.select}
      wide={wide}
    />
  )
  const detail = (
    <div ref={focus} tabIndex={-1} className="min-w-0">
      {viewer.selected && (
        <FrameDetail
          frame={viewer.selected}
          waiting={viewer.waiting}
          editing={viewer.editing}
          note={viewer.note}
          onNote={viewer.setNote}
          onOk={() => viewer.verdict("ok")}
          onEdit={viewer.edit}
          onSave={() => viewer.verdict("change")}
          onCancel={viewer.cancel}
        />
      )}
    </div>
  )
  return (
    <div
      className={
        wide ? "grid min-h-0 flex-1 grid-cols-2 gap-4" : "flex flex-col gap-4"
      }
    >
      {wide ? grid : detail}
      {wide ? detail : grid}
    </div>
  )
}
