import { MarkColorPicker } from "./mark-color-picker"
import type { MarkColor } from "@/lib/types"
import { useId, type Ref } from "react"
import { cancelNoteOnEscape } from "@/components/review/note-escape"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"

export function PictureMarkForm({
  heading,
  noteRef,
  note,
  setNote,
  color,
  setColor,
  onSave,
  onCancel,
}: {
  heading?: string
  noteRef?: Ref<HTMLTextAreaElement>
  note: string
  setNote(value: string): void
  color?: MarkColor
  setColor?(color: MarkColor): void
  onSave(): void
  onCancel(): void
}) {
  const noteId = useId()
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      {heading && <p>{heading}</p>}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={noteId}>Mit látsz itt?</FieldLabel>
          <Textarea
            ref={noteRef}
            id={noteId}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => cancelNoteOnEscape(event, onCancel)}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {color && setColor && (
          <MarkColorPicker color={color} onChange={setColor} />
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!note.trim()}>
            Mentés
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onCancel()
            }}
          >
            Mégse
          </Button>
        </div>
      </div>
    </form>
  )
}
