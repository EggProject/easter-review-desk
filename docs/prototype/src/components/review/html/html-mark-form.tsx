import { useId, useLayoutEffect, useRef } from "react"
import { cancelNoteOnEscape } from "@/components/review/note-escape"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { useHtmlMarkDraft } from "./use-html-mark-draft"

export function HtmlMarkForm({
  marking,
  onSave,
}: {
  marking: ReturnType<typeof useHtmlMarkDraft>
  onSave(): void
}) {
  const { draft, note, setNote, saving, cancel } = marking
  const noteId = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    if (draft) textarea.current?.focus()
  }, [draft])

  if (!draft) return null
  return (
    <form
      className="flex max-w-lg flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <p>
        {draft.label} · {draft.width} px
      </p>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={noteId}>Mit látsz itt?</FieldLabel>
          <Textarea
            ref={textarea}
            id={noteId}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => cancelNoteOnEscape(event, cancel)}
            disabled={saving}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving || !note.trim()}>
          {saving && (
            <Spinner data-icon="inline-start" aria-label="Kép készül" />
          )}
          Mentés
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={cancel}
          disabled={saving}
        >
          Mégse
        </Button>
      </div>
    </form>
  )
}
