import { useId, useLayoutEffect, useRef } from "react"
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
  const { draft, note, setNote, saving, canDraw, cancel } = marking
  const noteId = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    if (draft) textarea.current?.focus()
  }, [draft])

  if (!draft) return null
  const disabled = saving || !canDraw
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
            disabled={disabled}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={disabled || !note.trim()}>
          {saving && (
            <Spinner data-icon="inline-start" aria-label="Kép készül" />
          )}
          Mentés
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={cancel}
          disabled={disabled}
        >
          Mégse
        </Button>
      </div>
    </form>
  )
}
