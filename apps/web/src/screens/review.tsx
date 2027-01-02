import { useTranslation } from "@easter-review-desk/i18n/react"
import { reportMarkError } from "@easter-review-desk/review-state/components/review/marks/mark-error"
import { toast } from "@/components/ui/toast"
import { useLeaveGuard } from "@easter-review-desk/review-state/components/review/leave-guard"
import { MarkActionsProvider, type MarkActions } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { deleteReviewMark, editReviewMark } from "@easter-review-desk/review-state/components/review/image/review-mark-api"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import type { ImageReview } from "@easter-review-desk/review-state/lib/image-view"
import { htmlOrigin, htmlPaneEntries } from "@easter-review-desk/desk-navigation/lib/navigation/html-entries"
import { useArchivedReview } from "@easter-review-desk/desk-navigation/desk-navigation"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import type { VideoReview } from "@easter-review-desk/review-state/lib/video-view"
import { BatchScreen } from "./batch"
import { ReviewHtmlScreen } from "./review-html"
import { ReviewImageScreen } from "./review-image"
import { ReviewTextScreen } from "./review-text"
import { ReviewVariantsScreen } from "./review-variants"
import { ReviewVideoScreen } from "./review-video"

function ImageReview({ review }: { review: ImageReview }) {
  const actions: MarkActions = {
    updateMark(reviewId, markerId, change) {
      void editReviewMark(reviewId, markerId, change).catch((error: unknown) => {
        reportMarkError(toast, "markFailed", error)
      })
    },
    deleteMark(reviewId, markerId) {
      void deleteReviewMark(reviewId, markerId).catch((error: unknown) => {
        reportMarkError(toast, "deleteFailed", error)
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
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const current = state.reviews.find((item) => item.id === reviewId)
  const { loading, review } = useArchivedReview(current, decisionId)
  if (loading) return null
  if (review === undefined) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("review.missing")}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => { openScreen({ name: "inbox" }) }}>
            {t("review.backToList")}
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
      return <ReviewTextScreen review={review} />
    case "video":
      return <ReviewVideoScreen review={review satisfies VideoReview} />
    case "batch":
      return <BatchScreen review={review} />
    case "html": {
      const origin = htmlOrigin(document, window.location)
      return (
        <ReviewHtmlScreen
          review={review}
          htmlOrigin={origin}
          entries={htmlPaneEntries(review, origin)}
        />
      )
    }
  }
}
