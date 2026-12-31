import type { TFunction } from "@easter-review-desk/translations/translations"
import type { CaptureReply } from "@easter-review-desk/extension-messages/reply"

const reasons = {
  timeout: (t) => t("capture.timeout", { ns: "web" }),
  refused: (t) => t("capture.refused", { ns: "web" }),
  empty: (t) => t("capture.empty", { ns: "web" }),
  image: (t) => t("capture.image", { ns: "web" }),
  inactive: (t) => t("capture.inactive", { ns: "web" }),
  browser: (t) => t("capture.browser", { ns: "web" }),
} satisfies Record<string, (t: TFunction<"web">) => string>

export class CaptureError extends Error {
  constructor(readonly reason: keyof typeof reasons) {
    super(reason)
  }
}

type CaptureFailureReply = Extract<CaptureReply, { reviewDesk: "refused" | "capture-failed" }>

export function captureReplyError(reply: CaptureFailureReply): CaptureError {
  if (reply.reviewDesk === "refused") return new CaptureError("refused")
  return new CaptureError(reply.error === "inactive" ? "inactive" : "browser")
}

export function captureReason(error: unknown, t: TFunction<"web">): string {
  return error instanceof CaptureError ? reasons[error.reason](t) : reasons.browser(t)
}
