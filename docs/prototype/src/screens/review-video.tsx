import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ReviewFrame } from "@/components/review/review-frame"
import type { VideoReview } from "@/lib/types"

export function ReviewVideoScreen({ review }: { review: VideoReview }) {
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
