import type { CaptureReply } from "@easter-review-desk/extension-messages/reply"

export function captureFailure(id: string, error: unknown): CaptureReply {
  return {
    reviewDesk: "capture-failed",
    id,
    error: error instanceof Error ? error.message : String(error),
  }
}
