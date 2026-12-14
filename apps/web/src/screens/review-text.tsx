import { ReviewFrame } from "@/components/review/review-frame"
import type { TextReview } from "@/components/review/text/text-review"
import { TextViewer } from "@/components/review/text/text-viewer"

export function ReviewTextScreen({ review }: { review: TextReview }) {
  return (
    <ReviewFrame review={review}>
      <TextViewer review={review} />
    </ReviewFrame>
  )
}
