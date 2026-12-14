import { useEffect, useRef, useState } from "react"
import type { MarkActions } from "@/components/review/marks/mark-actions"
import { toast } from "@/components/ui/toast"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import {
  deleteVariantMark,
  editVariantMark,
  saveVariantMark,
} from "./variant-mark-api"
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
  const [markers, setMarkers] = useState<readonly Marker[]>(review.markers)
  const refreshState = useRef({ version: 0, seen: new Map<string, number>() })

  useEffect(() => {
    const state = refreshState.current
    state.version += 1
    for (const marker of review.markers) {
      state.seen.set(marker.id, state.version)
    }
    setMarkers(review.markers)
  }, [review.id, review.markers])

  async function save(draft: OptionMarkDraft): Promise<boolean> {
    try {
      const startedAt = refreshState.current.version
      const saved = await saveVariantMark(review.id, {
        kind: "variants",
        author: "user",
        ...draft,
        note: draft.note.trim(),
      })
      const suppliedByRefresh = (refreshState.current.seen.get(saved.id) ?? 0) > startedAt
      // Once a refresh carried this mark, later refreshes alone decide whether it still exists.
      if (!suppliedByRefresh) {
        setMarkers((current) =>
          current.some((marker) => marker.id === saved.id)
            ? current
            : [...current, saved]
        )
      }
      return true
    } catch (error) {
      reportFailure(SAVE_FAILED_TITLE, error)
      return false
    }
  }

  const actions: MarkActions = {
    updateMark(reviewId, markerId, change) {
      void editVariantMark(reviewId, markerId, change)
        .then((updated) => {
          setMarkers((current) =>
            current.map((marker) =>
              marker.id === updated.id ? updated : marker
            )
          )
        })
        .catch((error: unknown) => {
          reportFailure(SAVE_FAILED_TITLE, error)
        })
    },
    deleteMark(reviewId, markerId) {
      void deleteVariantMark(reviewId, markerId)
        .then(() => {
          setMarkers((current) =>
            current.filter((marker) => marker.id !== markerId)
          )
        })
        .catch((error: unknown) => {
          reportFailure(DELETE_FAILED_TITLE, error)
        })
    },
  }

  return { markers, actions, save }
}
