import { useLeaveGuard, useReportDraft } from "@/components/review/leave-guard"
import { useCallback, useId, useRef, useState } from "react"
import type { useMarkEditing } from "@/components/review/marks/mark-editor"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import type {
  MarkerRect,
  MarkPen,
} from "@/components/review/marks/picture-mark-overlay"
import { cancelNoteOnEscape } from "@/components/review/note-escape"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Kbd } from "@/components/ui/kbd"
import { Textarea } from "@/components/ui/textarea"
import { useRecordDecision } from "@/components/review/use-record-decision"
import { useDesk } from "@/lib/desk-context"
import { batchProgress } from "@/lib/review-logic"
import type { BatchReview, Frame } from "@/lib/types"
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
  /** Something half-written holds the picture: it cannot be marked as fine now. */
  locked: boolean
  editing: boolean
  note: string
  pen: MarkPen
  rect: MarkerRect | null
  markEditing: ReturnType<typeof useMarkEditing>
  onNote(value: string): void
  onPen(pen: MarkPen): void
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
  locked,
  editing,
  note,
  pen,
  rect,
  markEditing,
  onNote,
  onPen,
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
      <div className="flex flex-wrap items-center gap-2">
        <h2>
          {frame.page} · {frame.shot.width} px
        </h2>
        <Verdict frame={frame} />
      </div>
      <FramePicture
        key={frame.id}
        review={review}
        frame={frame}
        editing={editing}
        pen={pen}
        draft={rect && { ...rect, ...pen }}
        markEditing={markEditing}
        onDraw={(next) => {
          if (next) onDraw(next)
          // The drag took the focus off the note, and the person goes on typing.
          noteRef.current?.focus()
        }}
        buttons={
          <FrameVerdictButtons
            locked={locked}
            // One form at a time: not while a mark is being drawn or rewritten.
            editing={editing || markEditing.editingId !== undefined}
            onOk={onOk}
            onEdit={onEdit}
          />
        }
        form={
          waiting &&
          editing && (
            <PictureMarkForm
              hint={rect ? undefined : "Húzz keretet a képre."}
              noteRef={attachNote}
              note={note}
              setNote={onNote}
              color={pen.color}
              setColor={(color) => onPen({ ...pen, color })}
              shape={pen.shape}
              setShape={(shape) => onPen({ ...pen, shape })}
              canSave={rect !== null}
              onSave={onSave}
              onCancel={onCancel}
            />
          )
        }
      />
      <FrameComment
        // Not the bare id: the picture above is a sibling with that key.
        key={`note-${frame.id}`}
        review={review}
        frame={frame}
        waiting={waiting}
      />
    </div>
  )
}

function FrameVerdictButtons({
  locked,
  editing,
  onOk,
  onEdit,
}: Pick<FrameDetailProps, "locked" | "editing" | "onOk" | "onEdit">) {
  return (
    <>
      <Button disabled={locked} onClick={onOk}>
        Rendben{" "}
        <Kbd data-icon="inline-end" className="translate-x-0.5">
          A
        </Kbd>
      </Button>
      <Button variant="outline" disabled={editing} onClick={onEdit}>
        Változtatni{" "}
        <Kbd data-icon="inline-end" className="translate-x-0.5">
          X
        </Kbd>
      </Button>
    </>
  )
}

/** The note of the whole picture. It has its own field and its own save, apart from the marks drawn on the picture. */
function FrameComment({
  review,
  frame,
  waiting,
}: Pick<FrameDetailProps, "review" | "frame" | "waiting">) {
  const { dispatch } = useDesk()
  const fieldId = useId()
  const saved = frame.note ?? ""
  const [draft, setDraft] = useState({ saved, text: saved })
  // The saved note changes under the field when the picture is marked as fine.
  if (draft.saved !== saved) setDraft({ saved, text: saved })
  const dirty = draft.text.trim() !== saved
  useReportDraft(waiting && dirty ? "draft" : null)
  const reset = () => setDraft({ saved, text: saved })
  if (!waiting)
    return saved ? (
      <section aria-labelledby={fieldId} className="flex flex-col gap-2">
        <h2 id={fieldId}>Megjegyzés az egész képhez</h2>
        <p className="wrap-anywhere whitespace-pre-wrap">{saved}</p>
      </section>
    ) : null
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (!dirty || !draft.text.trim()) return
        dispatch({
          type: "set-frame-verdict",
          reviewId: review.id,
          frameId: frame.id,
          verdict: "change",
          note: draft.text,
        })
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={fieldId}>Megjegyzés az egész képhez</FieldLabel>
          <Textarea
            id={fieldId}
            aria-describedby={`${fieldId}-hint`}
            value={draft.text}
            onChange={(event) => setDraft({ saved, text: event.target.value })}
            onKeyDown={(event) => {
              if (dirty) cancelNoteOnEscape(event, reset)
            }}
          />
          <FieldDescription id={`${fieldId}-hint`}>
            Nem egy kerethez tartozik. Mentéskor a kép „Változtatás kell”
            jelzést kap.
          </FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="outline"
          disabled={!dirty || !draft.text.trim()}
        >
          Megjegyzés mentése
        </Button>
        {dirty && (
          <Button type="button" variant="ghost" onClick={reset}>
            Mégse
          </Button>
        )}
      </div>
    </form>
  )
}
