import type { ReactNode } from "react"
import { errorText, toastTitle } from "../../../lib/feedback.ts"

type MarkFeedback = {
  add(notice: { type: "error"; title: ReactNode; description: ReactNode }): void
}

export function reportMarkError(
  feedback: MarkFeedback,
  title: "markFailed" | "imageMarkFailed" | "deleteFailed",
  error: unknown,
) {
  feedback.add({ type: "error", title: toastTitle(title), description: errorText(error) })
}
