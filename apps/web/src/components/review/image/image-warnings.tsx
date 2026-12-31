import { Fragment } from "react"
import { Trans, useTranslation } from "@easter-review-desk/i18n/runtime"
import { TriangleAlertIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { shotAt } from "@easter-review-desk/review-state/lib/image-view"
import { widthMismatch } from "@easter-review-desk/review-state/lib/review-logic"
import type { Side } from "@easter-review-desk/domain-schemas/media"

export function ImageWarnings({
  sides,
  width,
}: {
  sides: Side[]
  width: number
}) {
  const { t } = useTranslation("web")
  return (
    <div data-testid="image-warnings" className="flex flex-col gap-2">
      {sides.map((side) => {
        const shot = shotAt(side, width)
        if (!shot) return null
        return (
          <div key={side.id} className="flex flex-col gap-2">
            {widthMismatch(shot) && (
              <Alert variant="warning" data-testid="image-width-warning">
                <TriangleAlertIcon aria-hidden="true" />
                <AlertTitle>{t("editors.image.widthMismatch")}</AlertTitle>
                <AlertDescription>
                  <Trans ns="web" i18nKey="editors.image.measured" values={{ label: side.label, width: shot.width, measured: shot.measuredWidth }} components={{ part: <Fragment /> }} />
                </AlertDescription>
              </Alert>
            )}
          </div>
        )
      })}
    </div>
  )
}
