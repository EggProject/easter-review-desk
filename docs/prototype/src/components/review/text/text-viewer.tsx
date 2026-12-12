import { useState } from "react"
import { useMinWidth } from "@/hooks/use-min-width"
import type { TextReview } from "@/lib/types"
import { TextWorkspace } from "./text-workspace"

function ReviewTextViewer({ review }: { review: TextReview }) {
  const wide = useMinWidth(900)
  const [layout, setLayout] = useState<"side" | "combined">(() =>
    wide ? "side" : "combined"
  )
  return <TextWorkspace review={review} layout={layout} setLayout={setLayout} />
}

export function TextViewer({ review }: { review: TextReview }) {
  return <ReviewTextViewer key={review.id} review={review} />
}
