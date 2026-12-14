import type { Marker, Passage } from "@easter-review-desk-mcp/contract/domain/mark"
import { TextMarkForm } from "./text-mark-form"
import { TextMarkList } from "./text-mark-list"
import type { TextReview } from "./text-review"

export function TextMarkArea({
  review,
  marks,
  draft,
  form,
  selectedId,
  selectMark,
}: {
  review: TextReview
  marks: readonly Marker[]
  draft: Passage | null
  form: {
    note: string
    setNote: (value: string) => void
    closeForm: () => void
    save: () => void
  }
  selectedId?: string
  selectMark: (id: string) => void
}) {
  return (
    <>
      {draft && (
        <TextMarkForm
          passage={draft}
          note={form.note}
          setNote={form.setNote}
          onCancel={form.closeForm}
          onSave={form.save}
        />
      )}
      <TextMarkList
        review={review}
        marks={marks}
        selectedId={selectedId}
        onSelect={selectMark}
      />
    </>
  )
}
