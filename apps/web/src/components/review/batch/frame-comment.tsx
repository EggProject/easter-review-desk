import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useId, useState } from "react"
import { cancelNoteOnEscape } from "@/components/review/marks/note-escape"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"

export function FrameComment({
  saved,
  text: draftText,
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
  const { t } = useTranslation("web")
  const fieldId = useId()
  const [whitespaceEdit, setWhitespaceEdit] = useState<{ saved: string; text: string }>()
  const text = draftText === saved && whitespaceEdit?.saved === saved ? whitespaceEdit.text : draftText
  const dirty = text.trim() !== saved
  if (!waiting)
    return saved ? (
      <section aria-labelledby={fieldId} className="flex flex-col gap-2">
        <h2 id={fieldId}>{t("editors.batch.comment")}</h2>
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
          <FieldLabel htmlFor={fieldId}>{t("editors.batch.comment")}</FieldLabel>
          <Textarea
            id={fieldId}
            aria-describedby={`${fieldId}-hint`}
            value={text}
            disabled={disabled}
            onChange={(event) => {
              const value = event.target.value
              setWhitespaceEdit(value.trim() === saved ? { saved, text: value } : undefined)
              onText(value)
            }}
            onKeyDown={(event) => {
              if (dirty) cancelNoteOnEscape(event, onCancel)
            }}
          />
          <FieldDescription id={`${fieldId}-hint`}>
            {t("editors.batch.commentHint")}
          </FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={disabled || !dirty || !text.trim()}>
          {t("editors.batch.saveComment")}
        </Button>
        {dirty && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={disabled}>
            {t("editors.cancel")}
          </Button>
        )}
      </div>
    </form>
  )
}
