import type { MarkActions } from "@/components/review/marks/mark-actions"
import { useRefreshedMarkers } from "@/components/review/image/use-refreshed-markers"
import { reportMarkError } from "@/components/review/marks/mark-error"
import {
  deleteReviewMark,
  editReviewMark,
  saveReviewMark,
} from "@/components/review/image/review-mark-api"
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
      reportMarkError("markFailed", error)
      return false
    }
  }

  const actions: MarkActions = {
    updateMark(reviewId, markerId, change) {
      void editReviewMark(reviewId, markerId, change)
        .then(replace)
        .catch((error: unknown) => {
          reportMarkError("markFailed", error)
        })
    },
    deleteMark(reviewId, markerId) {
      void deleteReviewMark(reviewId, markerId)
        .then(() => {
          remove(markerId)
        })
        .catch((error: unknown) => {
          reportMarkError("deleteFailed", error)
        })
    },
  }

  return { markers, actions, save }
}
