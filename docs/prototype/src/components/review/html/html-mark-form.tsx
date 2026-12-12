import { useId, useLayoutEffect, useRef } from "react"
import { cancelNoteOnEscape } from "@/components/review/note-escape"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import type { useHtmlMarkDraft } from "./use-html-mark-draft"

export function HtmlMarkForm({
  marking,
  onSave,
}: {
  marking: ReturnType<typeof useHtmlMarkDraft>
  onSave(): void
}) {
  const { draft, note, setNote, pending, cancel } = marking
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
      {pending ? (
        <>
          <Skeleton className="h-48 w-full" />
          <span role="status" className="sr-only">
            Kép készül
          </span>
        </>
      ) : (
        draft.picture && (
          <div className="relative overflow-hidden">
            <img
              src={draft.picture.src}
              alt="A megjelölt HTML-oldal"
              className="block w-full"
            />
            {draft.picture.w > 0 && draft.picture.h > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute border-2 border-destructive"
                style={{
                  left: `${draft.picture.x * 100}%`,
                  top: `${draft.picture.y * 100}%`,
                  width: `${draft.picture.w * 100}%`,
                  height: `${draft.picture.h * 100}%`,
                }}
              />
            )}
          </div>
        )
      )}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={noteId}>Mit látsz itt?</FieldLabel>
          <Textarea
            ref={textarea}
            id={noteId}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => cancelNoteOnEscape(event, cancel)}
            disabled={pending}
          />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !note.trim()}>
          Mentés
        </Button>
        <Button type="button" variant="outline" onClick={cancel}>
          Mégse
        </Button>
      </div>
    </form>
  )
}
