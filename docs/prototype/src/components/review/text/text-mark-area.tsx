import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import type { Passage, TextReview } from "@/lib/types"
import { TextMarkList } from "./text-mark-list"

function focusNote(element: HTMLTextAreaElement | null) {
  element?.focus()
}

export function TextMarkArea({
  review,
  draft,
  form,
  selectedId,
  selectMark,
}: {
  review: TextReview
  draft: Passage | null
  form: {
    note: string
    setNote(value: string): void
    closeForm(): void
    save(): void
  }
  selectedId?: string
  selectMark(id: string): void
}) {
  return (
    <>
      {draft && (
        <PictureMarkForm
          noteRef={focusNote}
          note={form.note}
          setNote={form.setNote}
          onCancel={form.closeForm}
          onSave={form.save}
        />
      )}
      <TextMarkList
        review={review}
        selectedId={selectedId}
        onSelect={selectMark}
      />
    </>
  )
}
