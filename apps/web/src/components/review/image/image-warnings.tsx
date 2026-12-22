import { TriangleAlertIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { shotAt } from "@/lib/image-view"
import { widthMismatch } from "@/lib/review-logic"
import type { Side } from "@easter-review-desk/contract/domain/media"

export function ImageWarnings({
  sides,
  width,
}: {
  sides: Side[]
  width: number
}) {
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
                <AlertTitle>Szélesség eltér</AlertTitle>
                <AlertDescription>
                  {side.label}: Jelölt szélesség: {shot.width}, mért szélesség:{" "}
                  {shot.measuredWidth}
                </AlertDescription>
              </Alert>
            )}
          </div>
        )
      })}
    </div>
  )
}
