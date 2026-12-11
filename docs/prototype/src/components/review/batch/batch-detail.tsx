import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Kbd } from "@/components/ui/kbd"
import { Textarea } from "@/components/ui/textarea"
import { useRecordDecision } from "@/components/review/use-record-decision"
import { useDesk } from "@/lib/desk-context"
import { batchProgress } from "@/lib/review-logic"
import type { BatchReview, Frame } from "@/lib/types"
import { BatchProgress, Verdict } from "./batch-parts"

export function BatchDecision({ review }: { review: BatchReview }) {
  const { dispatch } = useDesk()
  const record = useRecordDecision()
  const { open, ok, change } = batchProgress(review)
  return (
    <div className="flex flex-col gap-3">
      <BatchProgress review={review} />
      <Button
        variant="outline"
        disabled={!open}
        onClick={() =>
          dispatch({ type: "accept-remaining-frames", reviewId: review.id })
        }
      >
        A többi rendben
      </Button>
      <p>{open} kép vár átnézésre</p>
      <Button
        disabled={open > 0}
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

export function FrameDetail({
  frame,
  waiting,
  editing,
  note,
  onNote,
  onOk,
  onEdit,
  onSave,
  onCancel,
}: {
  frame: Frame
  waiting: boolean
  editing: boolean
  note: string
  onNote(value: string): void
  onOk(): void
  onEdit(): void
  onSave(): void
  onCancel(): void
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h2>{frame.page}</h2>
      <p>{frame.shot.width} px</p>
      <Verdict frame={frame} />
      {frame.note && <p>{frame.note}</p>}
      <img
        src={frame.shot.src}
        alt={`${frame.page}, ${frame.shot.width} px`}
        className="w-full"
      />
      {waiting && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={onOk}>
            Rendben <Kbd>A</Kbd>
          </Button>
          <Button variant="outline" onClick={onEdit}>
            Változtatás kell <Kbd>X</Kbd>
          </Button>
        </div>
      )}
      {waiting && editing && (
        <NoteEditor
          note={note}
          onNote={onNote}
          onSave={onSave}
          onCancel={onCancel}
        />
      )}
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
