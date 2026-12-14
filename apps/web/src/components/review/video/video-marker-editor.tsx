import { useCallback, useId, useState, type RefObject } from "react"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import { useReportDraft } from "@/components/review/leave-guard"
import { MarkColorPicker } from "@/components/review/marks/mark-color-picker"
import { MarkShapePicker } from "@/components/review/marks/mark-shape-picker"
import { cancelNoteOnEscape } from "@/components/review/marks/note-escape"
import type {
  MarkerRect,
  MarkPen,
} from "@/components/review/marks/picture-mark-overlay"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { formatTime } from "@/lib/video-view"

export type VideoDraft = { time: number; rect: MarkerRect | null; pen: MarkPen }

export type NewVideoMarker = Omit<Marker, "id" | "n" | "author"> & {
  time: number
}

const noFrame: MarkerRect = { x: 0, y: 0, w: 0, h: 0 }

// A form that opens under a tall picture would leave its colour picker and buttons below the fold.
function revealForm(node: HTMLFormElement | null) {
  node?.scrollIntoView({ block: "nearest" })
}

export function VideoMarkerEditor({
  draft,
  noteRef,
  saving,
  onPen,
  onSave,
  onClose,
}: {
  draft: VideoDraft
  /** The viewer gives the focus back to the note after a drag on the picture. */
  noteRef: RefObject<HTMLTextAreaElement | null>
  /** While the save is on its way the note, the pen and the shape stay as they were sent. */
  saving: boolean
  onPen: (pen: MarkPen) => void
  /** Resolves when the mark is stored. The viewer closes the draft, and only the draft this save was submitted for. */
  onSave: (marker: NewVideoMarker) => Promise<void>
  onClose: () => void
}) {
  useReportDraft("draft")
  const noteId = useId()
  const [note, setNote] = useState("")
  const focusNote = useCallback(
    (node: HTMLTextAreaElement | null) => {
      noteRef.current = node
      node?.focus()
    },
    [noteRef]
  )
  const { time, rect, pen } = draft

  function submit() {
    if (saving || !note.trim()) return
    // A mark of a moment has no frame, and then no colour and no shape either.
    const marker: NewVideoMarker = rect
      ? { ...rect, ...pen, note, time }
      : { ...noFrame, note, time }
    void onSave(marker).catch((error: unknown) => {
      toast.add({
        title: "A jelölés mentése nem sikerült",
        description: error instanceof Error ? error.message : String(error),
        type: "error",
      })
    })
  }

  return (
    <form
      ref={revealForm}
      className="flex scroll-mb-4 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <FieldGroup>
        <Field data-disabled={saving || undefined}>
          <FieldLabel htmlFor={noteId}>
            Mit látsz ennél a pillanatnál?
          </FieldLabel>
          <Textarea
            ref={focusNote}
            id={noteId}
            aria-describedby={`${noteId}-hint`}
            value={note}
            disabled={saving}
            onChange={(event) => {
              setNote(event.target.value)
            }}
            onKeyDown={(event) => {
              cancelNoteOnEscape(event, onClose)
            }}
          />
          <FieldDescription id={`${noteId}-hint`}>
            {`Jelölés ideje: ${formatTime(time)}. A megállított képre keretet is húzhatsz.`}
          </FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <FieldSet disabled={saving} className="contents">
          <FieldLegend className="sr-only">A keret megjelenése</FieldLegend>
          <MarkShapePicker
            shape={pen.shape}
            onChange={(shape) => {
              onPen({ ...pen, shape })
            }}
          />
          <MarkColorPicker
            color={pen.color}
            onChange={(color) => {
              onPen({ ...pen, color })
            }}
          />
        </FieldSet>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving || !note.trim()}>
            Mentés
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Mégse
          </Button>
        </div>
      </div>
    </form>
  )
}
