import { useId, useLayoutEffect, useRef } from "react"
import { MarkColorPicker } from "@/components/review/marks/mark-color-picker"
import { cancelNoteOnEscape } from "@/components/review/marks/note-escape"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { HtmlMarkPicture } from "./html-mark-picture"
import type { useHtmlMarkDraft } from "./use-html-mark-draft"

export function HtmlMarkForm({ capture, label, width, onSave, onCancel }: {
  capture: ReturnType<typeof useHtmlMarkDraft>
  label: string
  width: number
  onSave: () => void
  onCancel: () => void
}) {
  const { picture, pending, note, setNote, color, setColor, submitting } = capture
  const disabled = pending || submitting
  const noteId = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (picture) textarea.current?.focus({ preventScroll: true })
  }, [picture])
  if (!pending && !picture) return null
  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => {
      event.preventDefault()
      onSave()
    }}>
      <p>{label} · {width} px</p>
      {pending ? (
        <>
          <Skeleton className="h-48 w-full max-w-lg" />
          <span role="status" className="sr-only">Kép készül</span>
        </>
      ) : picture && (
        <div className="max-w-lg">
          <HtmlMarkPicture picture={picture} color={color}
            onLoad={() => actions.current?.scrollIntoView({ block: "nearest" })} />
        </div>
      )}
      <FieldGroup>
        <Field data-disabled={disabled}>
          <FieldLabel htmlFor={noteId}>Mit látsz itt?</FieldLabel>
          <Textarea ref={textarea} id={noteId} value={note} disabled={disabled}
            onKeyDown={(event) => { cancelNoteOnEscape(event, onCancel) }}
            onChange={(event) => { setNote(event.target.value) }} />
        </Field>
      </FieldGroup>
      <div ref={actions} className="flex scroll-mb-4 flex-wrap items-center gap-x-4 gap-y-3">
        <MarkColorPicker color={color} onChange={setColor} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={disabled || !note.trim()}>Mentés</Button>
          <Button type="button" variant="outline" onClick={onCancel}>Mégse</Button>
        </div>
      </div>
    </form>
  )
}
