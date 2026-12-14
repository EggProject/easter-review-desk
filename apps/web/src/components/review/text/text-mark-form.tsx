import { useId, type KeyboardEvent } from "react"
import type { Passage } from "@easter-review-desk-mcp/contract/domain/mark"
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

function escapeCancels(event: KeyboardEvent<HTMLTextAreaElement>, cancel: () => void) {
  if (event.key !== "Escape" || event.nativeEvent.isComposing) return
  event.preventDefault()
  event.stopPropagation()
  cancel()
}

export function TextMarkForm({
  passage,
  note,
  setNote,
  onSave,
  onCancel,
}: {
  passage: Passage
  note: string
  setNote: (value: string) => void
  onSave: () => void
  onCancel: () => void
}) {
  const noteId = useId()
  return (
    <form
      data-testid="text-mark-form"
      data-passage-side={passage.side}
      data-passage-start={passage.start}
      data-passage-end={passage.end}
      data-passage-quote={passage.quote}
      className="flex scroll-mb-4 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (note.trim()) onSave()
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={noteId}>Mit látsz itt?</FieldLabel>
          <Textarea
            ref={revealNote}
            id={noteId}
            value={note}
            onChange={(event) => {
              setNote(event.target.value)
            }}
            onKeyDown={(event) => {
              escapeCancels(event, onCancel)
            }}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!note.trim()}>
            Mentés
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            Mégse
          </Button>
        </div>
      </div>
    </form>
  )
}
