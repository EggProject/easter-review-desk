import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ReviewFrame } from "@/components/review/review-frame"
import type { VariantsReview } from "@/lib/types"

export function ReviewVariantsScreen({ review }: { review: VariantsReview }) {
  return (
    <ReviewFrame review={review}>
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Ez a nézet a következő lépésben készül el</EmptyTitle>
        </EmptyHeader>
      </Empty>
    </ReviewFrame>
  )
}
