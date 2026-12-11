import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ReviewFrame } from "@/components/review/review-frame"
import type { BatchReview } from "@/lib/types"

export function BatchScreen({ review }: { review: BatchReview }) {
  return (
    <ReviewFrame
      review={review}
      decisionSlot={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>
              A sorozat lezárása a következő lépésben készül el
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      }
    >
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Ez a nézet a következő lépésben készül el</EmptyTitle>
        </EmptyHeader>
      </Empty>
    </ReviewFrame>
  )
}
