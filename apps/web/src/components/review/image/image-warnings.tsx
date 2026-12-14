import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { shotAt } from "@/lib/image-view"
import { widthMismatch } from "@/lib/review-logic"
import type { Side } from "@easter-review-desk-mcp/contract/domain/media"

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
              <Alert data-testid="image-width-warning">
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
