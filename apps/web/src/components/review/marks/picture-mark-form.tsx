import { MarkColorPicker } from "./mark-color-picker"
import { MarkShapePicker } from "./mark-shape-picker"
import type { MarkColor, MarkShape } from "@easter-review-desk-mcp/contract/domain/mark"
import { useId, type Ref } from "react"
import { cancelNoteOnEscape } from "./note-escape"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"

// A form that opens under a tall picture would leave its colour picker and buttons below the fold.
function revealForm(node: HTMLFormElement | null) {
  node?.scrollIntoView({ block: "nearest" })
}

export function PictureMarkForm({
  label = "Mit látsz itt?",
  hint,
  noteRef,
  note,
  setNote,
  color,
  setColor,
  shape,
  setShape,
  canSave = true,
  onSave,
  onCancel,
}: {
  label?: string
  /** What is still missing before the mark can be saved. */
  hint?: string
  noteRef?: Ref<HTMLTextAreaElement>
  note: string
  setNote: (value: string) => void
  color?: MarkColor
  setColor?: (color: MarkColor) => void
  shape?: MarkShape
  setShape?: (shape: MarkShape) => void
  canSave?: boolean
  onSave: () => void
  onCancel: () => void
}) {
  const noteId = useId()
  return (
    <form
      ref={revealForm}
      className="flex scroll-mb-4 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) onSave()
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={noteId}>{label}</FieldLabel>
          <Textarea
            ref={noteRef}
            id={noteId}
            aria-describedby={hint ? `${noteId}-hint` : undefined}
            value={note}
            onChange={(event) => {
              setNote(event.target.value)
            }}
            onKeyDown={(event) => {
              cancelNoteOnEscape(event, onCancel)
            }}
          />
          {hint && (
            <FieldDescription id={`${noteId}-hint`}>{hint}</FieldDescription>
          )}
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {shape && setShape && (
          <MarkShapePicker shape={shape} onChange={setShape} />
        )}
        {color && setColor && (
          <MarkColorPicker color={color} onChange={setColor} />
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!canSave || !note.trim()}>
            Mentés
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            Mégse
          </Button>
        </div>
      </div>
    </form>
  )
}
