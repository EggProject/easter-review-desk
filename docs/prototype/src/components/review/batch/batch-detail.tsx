import { useLeaveGuard } from "@/components/review/leave-guard"
import { useCallback, useRef } from "react"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import type { MarkerRect } from "@/components/review/marks/picture-mark-overlay"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useRecordDecision } from "@/components/review/use-record-decision"
import { useDesk } from "@/lib/desk-context"
import { batchProgress } from "@/lib/review-logic"
import type { BatchReview, Frame, MarkColor } from "@/lib/types"
import { BatchProgress, Verdict } from "./batch-parts"
import { FramePicture } from "./frame-picture"
import { DecidedFrames } from "./decided-frames"

export function BatchDecision({
  review,
  selectedId,
  selectionDisabled,
  onSelect,
}: {
  review: BatchReview
  selectedId?: string
  selectionDisabled: boolean
  onSelect(frame: Frame): void
}) {
  const { dispatch } = useDesk()
  const record = useRecordDecision()
  const { state } = useLeaveGuard()
  const { open, ok, change } = batchProgress(review)
  return (
    <div className="flex flex-col gap-3">
      <BatchProgress review={review} />
      <Button
        variant="outline"
        disabled={!open || state !== "free"}
        focusableWhenDisabled
        className="aria-disabled:opacity-50"
        onClick={() =>
          dispatch({ type: "accept-remaining-frames", reviewId: review.id })
        }
      >
        A többi rendben
      </Button>
      <p>{open} kép vár átnézésre</p>
      <Button
        disabled={open > 0 || state !== "free"}
        onClick={() =>
          record(
            { type: "finish-batch", reviewId: review.id },
            `${ok} rendben, ${change} változtatás kell`
          )
        }
      >
        Lezárás
      </Button>
      <DecidedFrames
        review={review}
        selectedId={selectedId}
        selectionDisabled={selectionDisabled}
        onSelect={onSelect}
      />
    </div>
  )
}

type FrameDetailProps = {
  review: BatchReview
  frame: Frame
  waiting: boolean
  editing: boolean
  note: string
  color: MarkColor
  rect: MarkerRect | null
  onNote(value: string): void
  onColor(color: MarkColor): void
  onDraw(rect: MarkerRect): void
  onOk(): void
  onEdit(): void
  onSave(): void
  onCancel(): void
}

export function FrameDetail({
  review,
  frame,
  waiting,
  editing,
  note,
  color,
  rect,
  onNote,
  onColor,
  onDraw,
  onOk,
  onEdit,
  onSave,
  onCancel,
}: FrameDetailProps) {
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const attachNote = useCallback((node: HTMLTextAreaElement | null) => {
    noteRef.current = node
    node?.focus()
  }, [])
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h2>{frame.page}</h2>
      <p>{frame.shot.width} px</p>
      <Verdict frame={frame} />
      {frame.note && <p>{frame.note}</p>}
      <FramePicture
        key={frame.id}
        review={review}
        frame={frame}
        editing={editing}
        draft={rect && { ...rect, color }}
        onDraw={(next) => {
          if (next) onDraw(next)
          // The drag took the focus off the note, and the person goes on typing.
          noteRef.current?.focus()
        }}
        buttons={
          <FrameVerdictButtons editing={editing} onOk={onOk} onEdit={onEdit} />
        }
        form={
          waiting &&
          editing && (
            <PictureMarkForm
              label={rect ? undefined : "Mi a gond ezen a képen?"}
              noteRef={attachNote}
              note={note}
              setNote={onNote}
              color={color}
              setColor={onColor}
              onSave={onSave}
              onCancel={onCancel}
            />
          )
        }
      />
    </div>
  )
}

function FrameVerdictButtons({
  editing,
  onOk,
  onEdit,
}: Pick<FrameDetailProps, "editing" | "onOk" | "onEdit">) {
  return (
    <>
      <Tooltip>
        <TooltipTrigger render={<Button disabled={editing} onClick={onOk} />}>
          Rendben
        </TooltipTrigger>
        <TooltipContent>
          Rendben <Kbd>A</Kbd>
        </TooltipContent>
      </Tooltip>
      <Button variant="outline" onClick={onEdit}>
        Változtatni{" "}
        <Kbd data-icon="inline-end" className="translate-x-0.5">
          X
        </Kbd>
      </Button>
    </>
  )
}
