import { useLeaveGuard } from "@/components/review/leave-guard"
import type { RefObject } from "react"
import { cancelNoteOnEscape } from "@/components/review/note-escape"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Kbd } from "@/components/ui/kbd"
import { Textarea } from "@/components/ui/textarea"
import { useRecordDecision } from "@/components/review/use-record-decision"
import { useDesk } from "@/lib/desk-context"
import { batchProgress } from "@/lib/review-logic"
import type { BatchReview, Frame } from "@/lib/types"
import { BatchProgress, Verdict } from "./batch-parts"
import { FramePicture } from "./frame-picture"

export function BatchDecision({ review }: { review: BatchReview }) {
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
    </div>
  )
}

type FrameDetailProps = {
  review: BatchReview
  frame: Frame
  waiting: boolean
  editing: boolean
  marking: boolean
  note: string
  cancelMarkRef: RefObject<(() => void) | null>
  onMarking(pressed: boolean): void
  onNote(value: string): void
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
  marking,
  note,
  onMarking,
  cancelMarkRef,
  onNote,
  onOk,
  onEdit,
  onSave,
  onCancel,
}: FrameDetailProps) {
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
        marking={marking}
        editing={editing}
        onMarking={onMarking}
        cancelRef={cancelMarkRef}
        verdictButtons={
          <>
            <Button disabled={marking || editing} onClick={onOk}>
              Rendben <Kbd>A</Kbd>
            </Button>
            <Button variant="outline" disabled={marking} onClick={onEdit}>
              Változtatás kell <Kbd>X</Kbd>
            </Button>
          </>
        }
        verdictNote={
          waiting &&
          editing && (
            <NoteEditor
              note={note}
              onNote={onNote}
              onSave={onSave}
              onCancel={onCancel}
            />
          )
        }
      />
    </div>
  )
}

function NoteEditor({
  note,
  onNote,
  onSave,
  onCancel,
}: {
  note: string
  onNote(value: string): void
  onSave(): void
  onCancel(): void
}) {
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="batch-note">Mi a gond ezen a képen?</FieldLabel>
        <Textarea
          id="batch-note"
          autoFocus
          value={note}
          onChange={(event) => onNote(event.target.value)}
          onKeyDown={(event) => cancelNoteOnEscape(event, onCancel)}
        />
      </Field>
      <div className="flex gap-2">
        <Button disabled={!note.trim()} onClick={onSave}>
          Mentés
        </Button>
        <Button variant="outline" onClick={onCancel}>
          Mégse
        </Button>
      </div>
    </FieldGroup>
  )
}
