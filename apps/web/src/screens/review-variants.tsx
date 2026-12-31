import { ReviewFrame } from "@/components/review/review-frame"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { VariantsViewer } from "@/components/review/variants/variants-viewer"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import { htmlOrigin, variantHtmlEntries } from "@easter-review-desk/desk-navigation/lib/navigation/html-entries"

export function ReviewVariantsScreen({ review }: { review: VariantsReview }) {
  const origin = htmlOrigin(document, window.location)
  return (
    <ReviewFrame review={review} panel={<ReviewSidePanel review={review} />}>
      <VariantsViewer
        key={review.id}
        review={review}
        htmlOrigin={origin}
        entries={variantHtmlEntries(review, origin)}
      />
    </ReviewFrame>
  )
}
