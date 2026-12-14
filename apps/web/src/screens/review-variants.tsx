import { ReviewFrame } from "@/components/review/review-frame"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { VariantsViewer } from "@/components/review/variants/variants-viewer"
import type { VariantsReview } from "@/components/review/variants/variants-review"

export function ReviewVariantsScreen({ review }: { review: VariantsReview }) {
  return (
    <ReviewFrame review={review} panel={<ReviewSidePanel review={review} />}>
      <VariantsViewer key={review.id} review={review} />
    </ReviewFrame>
  )
}
