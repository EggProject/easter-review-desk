import { useId, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { useDesk } from "@/lib/desk-context"
import { formatTime } from "@/lib/video-view"

export function VideoMarkerEditor({
  reviewId,
  time,
  disabled,
  onClose,
}: {
  reviewId: string
  time: number
  disabled: boolean
  onClose(): void
}) {
  const { dispatch } = useDesk()
  const [note, setNote] = useState("")
  const fieldId = useId()

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled || !note.trim()) return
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
        <Field data-disabled={disabled}>
          <FieldLabel htmlFor={fieldId}>
            Mit látsz ennél a pillanatnál?
          </FieldLabel>
          <p id={`${fieldId}-time`}>Jelölés ideje: {formatTime(time)}</p>
          <Textarea
            id={fieldId}
            aria-describedby={`${fieldId}-time`}
            value={note}
            disabled={disabled}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={disabled || !note.trim()}>
          Mentés
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Mégse
        </Button>
      </div>
    </form>
  )
}
