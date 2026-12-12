import { useReportDraft } from "@/components/review/leave-guard"
import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { cancelNoteOnEscape } from "@/components/review/note-escape"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { useDesk } from "@/lib/desk-context"
import { formatTime } from "@/lib/video-view"

export function VideoMarkerEditor({
  reviewId,
  time,
  onClose,
}: {
  reviewId: string
  time: number
  onClose(): void
}) {
  const { dispatch } = useDesk()
  useReportDraft("draft")
  const [note, setNote] = useState("")
  const fieldId = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    textarea.current?.focus()
  }, [])

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!note.trim()) return
    dispatch({
      type: "add-marker",
      reviewId,
      marker: { x: 0, y: 0, w: 0, h: 0, note, time },
    })
    onClose()
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={save}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={fieldId}>
            Mit látsz ennél a pillanatnál?
          </FieldLabel>
          <p id={`${fieldId}-time`}>Jelölés ideje: {formatTime(time)}</p>
          <Textarea
            ref={textarea}
            id={fieldId}
            aria-describedby={`${fieldId}-time`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => cancelNoteOnEscape(event, onClose)}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!note.trim()}>
          Mentés
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Mégse
        </Button>
      </div>
    </form>
  )
}
