import { useId, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"

function restoreFocus(form: HTMLFormElement | null) {
  form?.parentElement
    ?.querySelector<HTMLButtonElement>("[data-image-draw-toggle]")
    ?.focus()
}

export function ImageMarkForm({
  label,
  width,
  note,
  setNote,
  onSave,
  onCancel,
}: {
  label: string
  width: number
  note: string
  setNote(value: string): void
  onSave(): void
  onCancel(): void
}) {
  const noteId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  return (
    <form
      ref={formRef}
      className="flex max-w-lg flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        restoreFocus(formRef.current)
        onSave()
      }}
    >
      <p>
        {label} · {width} px
      </p>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={noteId}>Mit látsz itt?</FieldLabel>
          <Textarea
            id={noteId}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!note.trim()}>
          Mentés
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            restoreFocus(formRef.current)
            onCancel()
          }}
        >
          Mégse
        </Button>
      </div>
    </form>
  )
}
