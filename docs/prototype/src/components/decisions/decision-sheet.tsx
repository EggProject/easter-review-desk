import { useLeaveGuard } from "@/components/review/leave-guard"
import { X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useDesk } from "@/lib/desk-context"
import { outcomeLabel } from "@/lib/review-logic"
import { reviewThumbs } from "@/lib/review-view"
import type { Decision } from "@/lib/types"

function DecisionDetails({ decision }: { decision: Decision }) {
  const { state } = useDesk()
  const review = state.reviews.find((item) => item.id === decision.reviewId)
  const shot = review && reviewThumbs(review, 1)[0]

  return (
    <ScrollArea className="min-h-0">
      <div className="flex flex-col gap-3 px-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{outcomeLabel(decision.outcome)}</Badge>
          <span>{decision.optionLabel}</span>
        </div>
        {decision.note && (
          <p className="break-words whitespace-pre-wrap">{decision.note}</p>
        )}
        <div className="flex flex-col gap-1">
          <h2>{review?.title ?? decision.reviewTitle}</h2>
          {review && <p>{review.question}</p>}
        </div>
        {shot && (
          <img
            src={shot.src}
            alt={`${shot.width} px széles képernyőkép`}
            className="w-full rounded-md"
          />
        )}
      </div>
    </ScrollArea>
  )
}

export function DecisionSheet({
  decision,
  opener,
  open,
  onClose,
}: {
  decision?: Decision
  opener?: HTMLElement
  open: boolean
  onClose(): void
}) {
  const { openScreen } = useLeaveGuard()

  return (
    <Sheet
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent showCloseButton={false} finalFocus={() => opener}>
        <SheetHeader className="pr-12">
          <SheetTitle>Döntés részletei</SheetTitle>
          <SheetDescription>
            <code>{decision?.id}</code>
          </SheetDescription>
        </SheetHeader>
        <SheetClose
          aria-label="Bezárás"
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute top-3 right-3"
            />
          }
        >
          <X data-icon="inline-end" />
        </SheetClose>
        {decision && (
          <>
            <DecisionDetails decision={decision} />
            <SheetFooter>
              <Button
                onClick={() =>
                  openScreen({ name: "review", reviewId: decision.reviewId })
                }
              >
                Tétel megnyitása
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
