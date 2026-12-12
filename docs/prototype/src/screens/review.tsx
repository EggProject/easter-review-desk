import { useLeaveGuard } from "@/components/review/leave-guard"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { useDesk } from "@/lib/desk-context"
import { BatchScreen } from "./batch"
import { ReviewHtmlScreen } from "./review-html"
import { ReviewImageScreen } from "./review-image"
import { ReviewTextScreen } from "./review-text"
import { ReviewVariantsScreen } from "./review-variants"
import { ReviewVideoScreen } from "./review-video"

export function ReviewScreen({ reviewId }: { reviewId: string }) {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const review = state.reviews.find((item) => item.id === reviewId)
  switch (review?.kind) {
    case "before-after":
    case "spec-vs-result":
    case "reference-vs-ours":
    case "single":
      return <ReviewImageScreen review={review} />
    case "variants":
      return <ReviewVariantsScreen review={review} />
    case "text":
      return <ReviewTextScreen review={review} />
    case "video":
      return <ReviewVideoScreen review={review} />
    case "batch":
      return <BatchScreen review={review} />
    case "html":
      return <ReviewHtmlScreen review={review} />
    default:
      return (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Ez a tétel nem található</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => openScreen({ name: "inbox" })}>
              Vissza a listához
            </Button>
          </EmptyContent>
        </Empty>
      )
  }
}
