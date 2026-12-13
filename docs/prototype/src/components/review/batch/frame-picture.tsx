import { useState, type ReactNode } from "react"
import { PictureMarkList } from "@/components/review/marks/picture-mark-list"
import {
  PictureMarkOverlay,
  type MarkerRect,
} from "@/components/review/marks/picture-mark-overlay"
import { markersOfFrame, pictureMarks } from "@/lib/mark-view"
import type { BatchReview, Frame, MarkColor } from "@/lib/types"

export function FramePicture({
  review,
  frame,
  editing,
  draft,
  onDraw,
  buttons,
  form,
}: {
  review: BatchReview
  frame: Frame
  editing: boolean
  draft: (MarkerRect & { color: MarkColor }) | null
  onDraw(rect: MarkerRect | null): void
  buttons: ReactNode
  form: ReactNode
}) {
  const [selectedId, setSelectedId] = useState<string>()
  const marks = pictureMarks(markersOfFrame(review, frame.id))
  const label = `${frame.page}, ${frame.shot.width} px`
  return (
    <>
      <div className="relative" style={{ maxWidth: frame.shot.width }}>
        <img src={frame.shot.src} alt={label} className="block w-full" />
        <PictureMarkOverlay
          marks={marks}
          label={label}
          selectedId={selectedId}
          onSelect={setSelectedId}
          drawing={editing}
          draft={draft}
          onFinish={onDraw}
        />
      </div>
      {review.status === "waiting-user" && (
        <div className="flex flex-wrap gap-2">{buttons}</div>
      )}
      {form}
      <PictureMarkList
        rows={marks.map((marker) => ({ marker }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        emptyText="Ehhez a képhez nincs jelölés"
      />
    </>
  )
}
