import type { DeskFeedback } from "@easter-review-desk/review-state/lib/desk-context"
import { errorText, toastTitle } from "@easter-review-desk/review-state/lib/feedback"
import { decisionReceipt } from "@/components/decisions/decision-text"
import { toast } from "@/components/ui/toast"

export const feedback: DeskFeedback = {
  reportError(error) {
    toast.add({ type: "error", title: errorText(error) })
  },
  decisionFailed(error) {
    toast.add({ type: "error", title: toastTitle("decisionFailed"), description: errorText(error) })
  },
  decisionSaved(decision) {
    toast.add({ type: "success", title: toastTitle("decisionSaved"), description: decisionReceipt(decision) })
  },
}
