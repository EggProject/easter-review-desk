import { toast } from "@/components/ui/toast"
import { useDesk } from "@/lib/desk-context"
import { nextDecisionId, screenAfterDecision } from "@/lib/review-view"
import type { DeskAction } from "@/lib/types"

export function useRecordDecision(): (
  action: Extract<DeskAction, { type: "decide" | "finish-batch" }>,
  optionLabel: string
) => void {
  const { state, dispatch } = useDesk()

  return (action, optionLabel) => {
    const id = nextDecisionId(state)
    dispatch(action)
    toast.add({
      title: "Döntés rögzítve",
      description: `${id} · ${optionLabel}`,
      type: "success",
    })
    dispatch({
      type: "open-screen",
      screen: screenAfterDecision(state, action.reviewId),
    })
  }
}
