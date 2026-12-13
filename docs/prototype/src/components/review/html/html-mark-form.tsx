import { useId, useLayoutEffect, useRef } from "react"
import { MarkColorPicker } from "@/components/review/marks/mark-color-picker"
import { markColorClasses } from "@/lib/mark-colors"
import { cn } from "cn"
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
  const { draft, note, setNote, color, setColor, pending, cancel } = marking
  const noteId = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const actions = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (draft) textarea.current?.focus()
  }, [draft])

  if (!draft) return null
  return (
    <form
      className="flex flex-col gap-3"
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
          <Skeleton className="h-48 w-full max-w-lg" />
          <span role="status" className="sr-only">
            Kép készül
          </span>
        </>
      ) : (
        draft.picture && (
          <div className="relative max-w-lg overflow-hidden">
            <img
              src={draft.picture.src}
              alt="A megjelölt HTML-oldal"
              className="block w-full"
              // Only now: the page is photographed as it stands, and the picture makes the form taller.
              onLoad={() =>
                actions.current?.scrollIntoView({ block: "nearest" })
              }
            />
            {draft.picture.w > 0 && draft.picture.h > 0 && (
              <div
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute border-2",
                  markColorClasses[color].border
                )}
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
      <div
        ref={actions}
        className="flex scroll-mb-4 flex-wrap items-center gap-x-4 gap-y-3"
      >
        <MarkColorPicker color={color} onChange={setColor} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || !note.trim()}>
            Mentés
          </Button>
          <Button type="button" variant="outline" onClick={cancel}>
            Mégse
          </Button>
        </div>
      </div>
    </form>
  )
}
