import type { Marker, Passage } from "@easter-review-desk/domain-schemas/mark"
import {
  MarkActionsProvider,
  type MarkActions,
} from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { TextMarkForm } from "./text-mark-form"
import { TextMarkList } from "./text-mark-list"
import type { TextReview } from "./text-review"

export function TextMarkArea({
  review,
  marks,
  draft,
  form,
  actions,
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
    save: () => Promise<void>
    saving: boolean
  }
  actions: MarkActions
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
          saving={form.saving}
        />
      )}
      <MarkActionsProvider actions={actions}>
        <TextMarkList
          review={review}
          marks={marks}
          selectedId={selectedId}
          onSelect={selectMark}
        />
      </MarkActionsProvider>
    </>
  )
}
