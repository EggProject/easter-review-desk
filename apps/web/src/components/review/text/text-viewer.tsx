import { useState } from "react"
import { useMinWidth } from "@/hooks/use-min-width"
import type { TextLayout } from "./text-controls"
import type { TextReview } from "./text-review"
import { TextWorkspace } from "./text-workspace"

function ReviewTextViewer({ review }: { review: TextReview }) {
  const wide = useMinWidth(900)
  const [layout, setLayout] = useState<TextLayout>(() =>
    wide ? "side" : "combined"
  )
  return <TextWorkspace review={review} layout={layout} setLayout={setLayout} />
}

export function TextViewer({ review }: { review: TextReview }) {
  return <ReviewTextViewer key={review.id} review={review} />
}
