import type { MarkActions } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { useRefreshedMarkers } from "@easter-review-desk/review-state/components/review/image/use-refreshed-markers"
import { reportMarkError } from "@easter-review-desk/review-state/components/review/marks/mark-error"
import { toast } from "@/components/ui/toast"
import {
  deleteReviewMark,
  editReviewMark,
  saveReviewMark,
} from "@easter-review-desk/review-state/components/review/image/review-mark-api"
import type { OptionMarkDraft } from "./variant-marks"
import type { VariantsReview } from "./variants-review"

export function useVariantMarkStore(review: VariantsReview) {
  const { markers, startSave, acknowledge, replace, remove } = useRefreshedMarkers(review.markers)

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
      reportMarkError(toast, "markFailed", error)
      return false
    }
  }

  const actions: MarkActions = {
    updateMark(reviewId, markerId, change) {
      void editReviewMark(reviewId, markerId, change)
        .then(replace)
        .catch((error: unknown) => {
          reportMarkError(toast, "markFailed", error)
        })
    },
    deleteMark(reviewId, markerId) {
      void deleteReviewMark(reviewId, markerId)
        .then(() => {
          remove(markerId)
        })
        .catch((error: unknown) => {
          reportMarkError(toast, "deleteFailed", error)
        })
    },
  }

  return { markers, actions, save }
}
