import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import type { Passage, TextReview } from "@/lib/types"
import { TextMarkList } from "./text-mark-list"

export function TextMarkArea({
  review,
  draft,
  waiting,
  form,
  selectedId,
  selectMark,
}: {
  review: TextReview
  draft: Passage | null
  waiting: boolean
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
      {draft && waiting && (
        <PictureMarkForm
          noteRef={(element) => element?.focus()}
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
