import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { captureReason } from "./reason"

function CaptureFailure({ error }: { error: unknown }) {
  const { t } = useTranslation("web")
  return captureReason(error, t)
}

export function captureErrorText(error: unknown) {
  return <CaptureFailure error={error} />
}
