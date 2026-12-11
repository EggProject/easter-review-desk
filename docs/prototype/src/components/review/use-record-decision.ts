import { toast } from "@/components/ui/toast"
import { useDesk } from "@/lib/desk-context"
import { neighbourWaitingIds } from "@/lib/review-logic"
import { nextDecisionId } from "@/lib/review-view"
import type { DeskAction } from "@/lib/types"

export function useRecordDecision(): (
  action: Extract<DeskAction, { type: "decide" | "finish-batch" }>,
  optionLabel: string
) => void {
  const { state, dispatch } = useDesk()

  return (action, optionLabel) => {
    const id = nextDecisionId(state)
    const { next, prev } = neighbourWaitingIds(state, action.reviewId)
    dispatch(action)
    toast.add({
      title: "Döntés rögzítve",
      description: `${id} · ${optionLabel}`,
      type: "success",
    })
    const reviewId = next ?? prev
    dispatch({
      type: "open-screen",
      screen: reviewId ? { name: "review", reviewId } : { name: "inbox" },
    })
  }
}
