import { useTranslation } from "@easter-review-desk/i18n/react"
import { captureReason } from "@easter-review-desk/page-capture/capture-errors"

function CaptureFailure({ error }: { error: unknown }) {
  const { t } = useTranslation("web")
  return captureReason(error, t)
}

export function captureErrorText(error: unknown) {
  return <CaptureFailure error={error} />
}
