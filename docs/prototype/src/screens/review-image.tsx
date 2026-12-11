import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ReviewFrame } from "@/components/review/review-frame"
import type { ImageReview } from "@/lib/types"

export function ReviewImageScreen({ review }: { review: ImageReview }) {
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
