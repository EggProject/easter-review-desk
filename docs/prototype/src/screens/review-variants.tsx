import { ReviewFrame } from "@/components/review/review-frame"
import { VariantsViewer } from "@/components/review/variants/variants-viewer"
import type { VariantsReview } from "@/lib/types"

export function ReviewVariantsScreen({ review }: { review: VariantsReview }) {
  return (
    <ReviewFrame review={review}>
      <VariantsViewer review={review} />
    </ReviewFrame>
  )
}
