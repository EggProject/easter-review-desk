import { useState } from "react"
import { ReviewFrame } from "@/components/review/review-frame"
import { ImageMarkForm } from "@/components/review/image/image-mark-form"
import { ImageMarkList } from "@/components/review/image/image-mark-list"
import {
  ImageToolbar,
  type ImageSize,
  type ImageView,
} from "@/components/review/image/image-toolbar"
import { ImageViews } from "@/components/review/image/image-views"
import { ImageWarnings } from "@/components/review/image/image-warnings"
import { useImageMarks } from "@/components/review/image/use-image-marks"
import { availableWidths, shotAt, startWidth } from "@/lib/image-view"
import type { ImageReview } from "@/lib/types"

function ImageViewer({ review }: { review: ImageReview }) {
  const [width, setWidth] = useState(() => startWidth(review))
  const [view, setView] = useState<ImageView>("side")
  const [size, setSize] = useState<ImageSize>("fit")
  const marks = useImageMarks(review, width, view)
  const sides = [...review.sides].sort((a, b) => a.id.localeCompare(b.id))
  const draftSide = sides.find((side) => side.id === marks.draft?.sideId)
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
        setWidth={(value) => {
          if (width === value) return
          marks.clearDraft()
          setWidth(value)
        }}
        paired={sides.length === 2}
        view={view}
        setView={(value) => {
          if (view === value) return
          marks.clearDraft()
          setView(value)
        }}
        size={size}
        setSize={setSize}
        marks={marks}
      />
      {marks.canDraw && marks.drawing && marks.draft && draftSide && (
        <ImageMarkForm
          label={draftSide.label}
          width={width}
          note={marks.draft.note}
          setNote={marks.setNote}
          onSave={marks.save}
          onCancel={marks.clearDraft}
        />
      )}
      <ImageWarnings sides={shownSides} width={width} />
      <ImageViews
        sides={sides}
        width={width}
        view={view}
        size={size}
        marks={marks}
      />
      <ImageMarkList sides={sides} marks={marks} />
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
