import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { MarkColorPicker } from "./mark-color-picker"
import { MarkShapePicker } from "./mark-shape-picker"
import type { MarkColor, MarkShape } from "@easter-review-desk/contract/domain/mark"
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
  label,
  hint,
  noteRef,
  note,
  setNote,
  color,
  setColor,
  shape,
  setShape,
  canSave = true,
  disabled = false,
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
  /** Locks the fields and Save while a mark is being sent, keeping Cancel usable. */
  disabled?: boolean
  onSave: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation("web")
  const noteId = useId()
  const hasLook = Boolean((shape && setShape) || (color && setColor))
  return (
    <form
      ref={revealForm}
      className="flex scroll-mb-4 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (!disabled && canSave) onSave()
      }}
    >
      <FieldGroup>
        <Field data-disabled={disabled || undefined}>
          <FieldLabel htmlFor={noteId}>{label ?? t("editors.mark.note")}</FieldLabel>
          <Textarea
            ref={noteRef}
            id={noteId}
            disabled={disabled}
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
        {/* Fieldset disables the colour and shape toggle groups uniformly without changing the shared picker API. */}
        {hasLook && (
          <fieldset
            disabled={disabled}
            className="flex flex-wrap items-center gap-x-4 gap-y-3"
          >
            {shape && setShape && (
              <MarkShapePicker shape={shape} onChange={setShape} />
            )}
            {color && setColor && (
              <MarkColorPicker color={color} onChange={setColor} />
            )}
          </fieldset>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={disabled || !canSave || !note.trim()}>
            {t("editors.save")}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("editors.cancel")}
          </Button>
        </div>
      </div>
    </form>
  )
}
