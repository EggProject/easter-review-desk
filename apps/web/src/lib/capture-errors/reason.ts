import type { CaptureReply } from "@easter-review-desk-mcp/contract/extension/reply"

const reasons = {
  timeout: "A bővítmény nem válaszolt időben.",
  refused: "A bővítmény ezt a címet nem szolgálja ki.",
  empty: "A keretből most semmi nem látszik a képernyőn.",
  image: "A képet nem sikerült feldolgozni.",
  inactive: "A kép csak akkor készül el, ha ez a fül van elöl.",
  browser: "A böngésző nem adott képet.",
}

export class CaptureError extends Error {
  constructor(reason: keyof typeof reasons) {
    super(reasons[reason])
  }
}

type CaptureFailureReply = Extract<CaptureReply, { reviewDesk: "refused" | "capture-failed" }>

export function captureReplyError(reply: CaptureFailureReply): CaptureError {
  if (reply.reviewDesk === "refused") return new CaptureError("refused")
  return new CaptureError(reply.error === "inactive" ? "inactive" : "browser")
}

export function captureErrorText(error: unknown): string {
  return error instanceof CaptureError ? error.message : reasons.browser
}
