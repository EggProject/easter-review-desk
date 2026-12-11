import { useState } from "react"
import { ReviewFrame } from "@/components/review/review-frame"
import {
  ImageToolbar,
  type ImageSize,
  type ImageView,
} from "@/components/review/image/image-toolbar"
import { ImageViews } from "@/components/review/image/image-views"
import { ImageWarnings } from "@/components/review/image/image-warnings"
import { availableWidths, shotAt, startWidth } from "@/lib/image-view"
import type { ImageReview } from "@/lib/types"

function ImageViewer({ review }: { review: ImageReview }) {
  const [width, setWidth] = useState(() => startWidth(review))
  const [view, setView] = useState<ImageView>("side")
  const [size, setSize] = useState<ImageSize>("fit")
  const sides = [...review.sides].sort((a, b) => a.id.localeCompare(b.id))
  const shownSides =
    view !== "side" &&
    sides.length === 2 &&
    sides.some((side) => !shotAt(side, width))
      ? []
      : sides
  return (
    <div className="flex min-w-0 flex-col gap-4 p-4">
      <ImageToolbar
        widths={availableWidths(review)}
        width={width}
        setWidth={setWidth}
        paired={sides.length === 2}
        view={view}
        setView={setView}
        size={size}
        setSize={setSize}
      />
      <ImageWarnings sides={shownSides} width={width} />
      <ImageViews sides={sides} width={width} view={view} size={size} />
    </div>
  )
}

export function ReviewImageScreen({ review }: { review: ImageReview }) {
  return (
    <ReviewFrame review={review}>
      <ImageViewer key={review.id} review={review} />
    </ReviewFrame>
  )
}
