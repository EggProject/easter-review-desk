import { HtmlMarkingViewer } from "@/components/review/html/html-marking-viewer"
import { ReviewFrame } from "@/components/review/review-frame"
import { markersOfPane } from "@/lib/mark-view"
import type { HtmlReview } from "@/lib/types"

export function ReviewHtmlScreen({ review }: { review: HtmlReview }) {
  const panes = review.panes.map((pane) => ({
    ...pane,
    location: { sideId: pane.id },
    marks: markersOfPane(review, pane.id),
  }))
  return (
    <ReviewFrame review={review} lowerPanel>
      <HtmlMarkingViewer key={review.id} review={review} panes={panes} />
    </ReviewFrame>
  )
}
