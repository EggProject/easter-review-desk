import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { useEffect, useState } from "react"
import { readDecisionDetail } from "@easter-review-desk/review-state/components/decisions/decision-reads"
import type { Review } from "@easter-review-desk/review-state/lib/types"
import { archivedReview } from "./archived-review.ts"

type Loaded = {
  readonly decisionId: string
  readonly review: Review | undefined
}

export function useArchivedReview(
  review: Review | undefined,
  decisionId: string | undefined
): { readonly loading: boolean; readonly review: Review | undefined } {
  const { feedback } = useDesk()
  const [loaded, setLoaded] = useState<Loaded>()

  useEffect(() => {
    if (decisionId === undefined || review === undefined) return
    const controller = new AbortController()
    void readDecisionDetail(decisionId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) {
          setLoaded({ decisionId, review: archivedReview(review, detail) })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        feedback.reportError(error)
        setLoaded({ decisionId, review: undefined })
      })
    return () => {
      controller.abort()
    }
  }, [review, decisionId, feedback])

  if (decisionId === undefined || review === undefined) return { loading: false, review }
  if (loaded?.decisionId === decisionId) return { loading: false, review: loaded.review }
  return { loading: true, review: undefined }
}
