import { useLeaveGuard } from "@/components/review/leave-guard"
import { MarkActionsProvider, type MarkActions } from "@/components/review/marks/mark-actions"
import { deleteReviewMark, editReviewMark } from "@/components/review/image/review-mark-api"
import { toast } from "@/components/ui/toast"
import { ReviewFrame } from "@/components/review/review-frame"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { TextViewer } from "@/components/review/text/text-viewer"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { useDesk } from "@/lib/desk-context"
import type { ImageReview } from "@/lib/image-view"
import { htmlPaneEntries } from "@/lib/navigation/html-entries"
import { useArchivedReview } from "@/lib/navigation/use-archived-review"
import type { TextReview } from "@/components/review/text/text-review"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import type { VideoReview } from "@/lib/video-view"
import { BatchScreen } from "./batch"
import { ReviewHtmlScreen } from "./review-html"
import { ReviewImageScreen } from "./review-image"
import { ReviewVariantsScreen } from "./review-variants"
import { ReviewVideoScreen } from "./review-video"

function reportMarkError(title: string, error: unknown) {
  toast.add({
    type: "error",
    title,
    description: error instanceof Error ? error.message : String(error),
  })
}

function ImageReview({ review }: { review: ImageReview }) {
  const actions: MarkActions = {
    updateMark(reviewId, markerId, change) {
      void editReviewMark(reviewId, markerId, change).catch((error: unknown) => {
        reportMarkError("A jelölés mentése nem sikerült", error)
      })
    },
    deleteMark(reviewId, markerId) {
      void deleteReviewMark(reviewId, markerId).catch((error: unknown) => {
        reportMarkError("A jelölés törlése nem sikerült", error)
      })
    },
  }
  return (
    <MarkActionsProvider actions={actions}>
      <ReviewImageScreen review={review} />
    </MarkActionsProvider>
  )
}

export function ReviewScreen({
  reviewId,
  decisionId,
}: {
  reviewId: string
  decisionId?: string
}) {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const current = state.reviews.find((item) => item.id === reviewId)
  const { loading, review } = useArchivedReview(current, decisionId)
  if (loading) return null
  if (review === undefined) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Ez a tétel nem található</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => { openScreen({ name: "inbox" }) }}>
            Vissza a listához
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  switch (review.kind) {
    case "before-after":
    case "spec-vs-result":
    case "reference-vs-ours":
    case "single":
      return <ImageReview review={review satisfies ImageReview} />
    case "variants":
      return <ReviewVariantsScreen review={review satisfies VariantsReview} />
    case "text":
      return (
        <ReviewFrame
          review={review satisfies TextReview}
          panel={<ReviewSidePanel review={review} />}
        >
          <TextViewer review={review} />
        </ReviewFrame>
      )
    case "video":
      return <ReviewVideoScreen review={review satisfies VideoReview} />
    case "batch":
      return <BatchScreen review={review} />
    case "html":
      return (
        <ReviewHtmlScreen
          review={review}
          htmlOrigin={window.location.origin}
          entries={htmlPaneEntries(review, window.location.origin)}
        />
      )
  }
}
