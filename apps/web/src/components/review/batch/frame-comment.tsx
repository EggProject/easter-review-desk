import { useId } from "react"
import { cancelNoteOnEscape } from "@/components/review/marks/note-escape"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"

export function FrameComment({
  saved,
  text,
  waiting,
  disabled,
  onText,
  onSave,
  onCancel,
}: {
  saved: string
  text: string
  waiting: boolean
  disabled: boolean
  onText: (text: string) => void
  onSave: () => void
  onCancel: () => void
}) {
  const fieldId = useId()
  const dirty = text !== saved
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
        if (!disabled && dirty && text.trim()) onSave()
      }}
    >
      <FieldGroup>
        <Field data-disabled={disabled || undefined}>
          <FieldLabel htmlFor={fieldId}>Megjegyzés az egész képhez</FieldLabel>
          <Textarea
            id={fieldId}
            aria-describedby={`${fieldId}-hint`}
            value={text}
            disabled={disabled}
            onChange={(event) => {
              onText(event.target.value)
            }}
            onKeyDown={(event) => {
              if (dirty) cancelNoteOnEscape(event, onCancel)
            }}
          />
          <FieldDescription id={`${fieldId}-hint`}>
            Nem egy kerethez tartozik. Mentéskor a kép „Változtatás kell”
            jelzést kap.
          </FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={disabled || !dirty || !text.trim()}>
          Megjegyzés mentése
        </Button>
        {dirty && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={disabled}>
            Mégse
          </Button>
        )}
      </div>
    </form>
  )
}
