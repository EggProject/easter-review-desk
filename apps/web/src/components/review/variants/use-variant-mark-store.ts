import type { MarkActions } from "@/components/review/marks/mark-actions"
import { useRefreshedMarkers } from "@/components/review/image/use-refreshed-markers"
import { toast } from "@/components/ui/toast"
import {
  deleteReviewMark,
  editReviewMark,
  saveReviewMark,
} from "@/components/review/image/review-mark-api"
import type { OptionMarkDraft } from "./variant-marks"
import type { VariantsReview } from "./variants-review"

const SAVE_FAILED_TITLE = "A jelölés mentése nem sikerült"
const DELETE_FAILED_TITLE = "A jelölés törlése nem sikerült"

function reportFailure(title: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  toast.add({
    title,
    description: message,
    type: "error",
  })
}

export function useVariantMarkStore(review: VariantsReview) {
  const { markers, startSave, acknowledge, replace, remove } = useRefreshedMarkers(review.id, review.markers)

  async function save(draft: OptionMarkDraft): Promise<boolean> {
    try {
      const startedAt = startSave()
      const saved = await saveReviewMark(review.id, {
        kind: "variants",
        author: "user",
        ...draft,
        note: draft.note.trim(),
      })
      acknowledge(saved, startedAt)
      return true
    } catch (error) {
      reportFailure(SAVE_FAILED_TITLE, error)
      return false
    }
  }

  const actions: MarkActions = {
    updateMark(reviewId, markerId, change) {
      void editReviewMark(reviewId, markerId, change)
        .then(replace)
        .catch((error: unknown) => {
          reportFailure(SAVE_FAILED_TITLE, error)
        })
    },
    deleteMark(reviewId, markerId) {
      void deleteReviewMark(reviewId, markerId)
        .then(() => {
          remove(markerId)
        })
        .catch((error: unknown) => {
          reportFailure(DELETE_FAILED_TITLE, error)
        })
    },
  }

  return { markers, actions, save }
}
