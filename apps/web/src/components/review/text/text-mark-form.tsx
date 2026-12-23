import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { cancelNoteOnEscape } from "../marks/note-escape"
import { useId } from "react"
import type { Passage } from "@easter-review-desk/contract/domain/mark"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"

// A form that opens under a tall text would leave its buttons below the fold.
function revealNote(node: HTMLTextAreaElement | null) {
  node?.scrollIntoView({ block: "nearest" })
  node?.focus()
}

export function TextMarkForm({
  passage,
  note,
  setNote,
  onSave,
  onCancel,
  saving,
}: {
  passage: Passage
  note: string
  setNote: (value: string) => void
  onSave: () => Promise<void>
  onCancel: () => void
  saving: boolean
}) {
  const { t } = useTranslation("web")
  const noteId = useId()
  return (
    <form
      data-testid="text-mark-form"
      data-passage-side={passage.side}
      data-passage-start={passage.start}
      data-passage-end={passage.end}
      data-passage-quote={passage.quote}
      aria-busy={saving}
      className="flex scroll-mb-4 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (!saving && note.trim()) void onSave()
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={noteId}>{t("editors.mark.note")}</FieldLabel>
          <Textarea
            ref={revealNote}
            id={noteId}
            value={note}
            readOnly={saving}
            onChange={(event) => {
              setNote(event.target.value)
            }}
            onKeyDown={(event) => {
              cancelNoteOnEscape(event, onCancel)
            }}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving || !note.trim()}>
            {t("editors.save")}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
            {t("editors.cancel")}
          </Button>
        </div>
      </div>
    </form>
  )
}
