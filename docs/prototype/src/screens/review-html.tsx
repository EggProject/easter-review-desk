import { ReviewFrame } from "@/components/review/review-frame"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import type { HtmlReview } from "@/lib/types"

export function ReviewHtmlScreen({ review }: { review: HtmlReview }) {
  return (
    <ReviewFrame review={review}>
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Ez a nézet a következő lépésben készül el</EmptyTitle>
        </EmptyHeader>
      </Empty>
    </ReviewFrame>
  )
}
