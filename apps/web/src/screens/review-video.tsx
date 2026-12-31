import { ReviewFrame } from "@/components/review/review-frame"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { VideoViewer } from "@/components/review/video/video-viewer"
import type { VideoReview } from "@easter-review-desk/review-state/lib/video-view"

export function ReviewVideoScreen({ review }: { review: VideoReview }) {
  return (
    <ReviewFrame review={review} panel={<ReviewSidePanel review={review} />}>
      <VideoViewer key={review.id} review={review} />
    </ReviewFrame>
  )
}
