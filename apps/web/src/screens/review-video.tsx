import { ReviewFrame } from "@/components/review/review-frame"
import type { NewVideoMarker } from "@/components/review/video/video-marker-editor"
import { VideoViewer } from "@/components/review/video/video-viewer"
import type { VideoReview } from "@/lib/video-view"

export function ReviewVideoScreen({
  review,
  onAddMarker,
}: {
  review: VideoReview
  onAddMarker?: (marker: NewVideoMarker) => void | Promise<void>
}) {
  return (
    <ReviewFrame review={review}>
      <VideoViewer
        key={review.id}
        review={review}
        onAddMarker={onAddMarker}
      />
    </ReviewFrame>
  )
}
