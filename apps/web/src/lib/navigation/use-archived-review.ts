import { errorText } from "@/lib/feedback"
import { useEffect, useState } from "react"
import { readDecisionDetail } from "@/components/decisions/decision-reads"
import { toast } from "@/components/ui/toast"
import type { Review } from "@/lib/types"
import { archivedReview } from "./archived-review"

type Loaded = {
  readonly decisionId: string
  readonly review: Review | undefined
}

export function useArchivedReview(
  review: Review | undefined,
  decisionId: string | undefined
): { readonly loading: boolean; readonly review: Review | undefined } {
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
        toast.add({
          type: "error",
          title: errorText(error),
        })
        setLoaded({ decisionId, review: undefined })
      })
    return () => {
      controller.abort()
    }
  }, [review, decisionId])

  if (decisionId === undefined) return { loading: false, review }
  if (loaded?.decisionId === decisionId) return { loading: false, review: loaded.review }
  return { loading: true, review: undefined }
}
