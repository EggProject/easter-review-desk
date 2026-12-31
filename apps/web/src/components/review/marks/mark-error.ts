import { toast } from "@/components/ui/toast"
import { errorText, toastTitle } from "@easter-review-desk/review-state/lib/feedback"

export function reportMarkError(title: "markFailed" | "imageMarkFailed" | "deleteFailed", error: unknown) {
  toast.add({ type: "error", title: toastTitle(title), description: errorText(error) })
}
