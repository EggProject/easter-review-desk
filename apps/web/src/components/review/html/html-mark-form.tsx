import { useId, useLayoutEffect, useRef } from "react"
import { MarkColorPicker } from "@/components/review/marks/mark-color-picker"
import { cancelNoteOnEscape } from "@/components/review/marks/note-escape"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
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
  const { picture, note, setNote, color, setColor, submitting } = capture
  const noteId = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { textarea.current?.focus({ preventScroll: true }) }, [picture])
  if (!picture) return null
  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => {
      event.preventDefault()
      onSave()
    }}>
      <p>{label} · {width} px</p>
      <div className="max-w-lg">
        <HtmlMarkPicture picture={picture} color={color}
          onLoad={() => actions.current?.scrollIntoView({ block: "nearest" })} />
      </div>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={noteId}>Mit látsz itt?</FieldLabel>
          <Textarea ref={textarea} id={noteId} value={note} disabled={submitting}
            onKeyDown={(event) => { cancelNoteOnEscape(event, onCancel) }}
            onChange={(event) => { setNote(event.target.value) }} />
        </Field>
      </FieldGroup>
      <div ref={actions} className="flex scroll-mb-4 flex-wrap items-center gap-x-4 gap-y-3">
        <MarkColorPicker color={color} onChange={setColor} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={submitting || !note.trim()}>Mentés</Button>
          <Button type="button" variant="outline" onClick={onCancel}>Mégse</Button>
        </div>
      </div>
    </form>
  )
}
