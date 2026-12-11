import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ReviewFrame } from "@/components/review/review-frame"
import type { TextReview } from "@/lib/types"

export function ReviewTextScreen({ review }: { review: TextReview }) {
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
