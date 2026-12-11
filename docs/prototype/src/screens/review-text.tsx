import { ReviewFrame } from "@/components/review/review-frame"
import { TextViewer } from "@/components/review/text/text-viewer"
import type { TextReview } from "@/lib/types"

export function ReviewTextScreen({ review }: { review: TextReview }) {
  return (
    <ReviewFrame review={review}>
      <TextViewer review={review} />
    </ReviewFrame>
  )
}
