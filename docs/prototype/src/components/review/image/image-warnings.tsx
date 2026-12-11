import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { shotAt } from "@/lib/image-view"
import { widthMismatch } from "@/lib/review-logic"
import type { Side } from "@/lib/types"

export function ImageWarnings({
  sides,
  width,
}: {
  sides: Side[]
  width: number
}) {
  return (
    <div className="flex flex-col gap-2">
      {sides.map((side) => {
        const shot = shotAt(side, width)
        if (!shot) return null
        return (
          <div key={side.id} className="flex flex-col gap-2">
            {shot.stale && (
              <Alert>
                <AlertTitle>Elavult kép</AlertTitle>
                <AlertDescription>
                  {side.label}: {shot.commit}
                </AlertDescription>
              </Alert>
            )}
            {widthMismatch(shot) && (
              <Alert>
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
