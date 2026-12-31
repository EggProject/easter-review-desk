import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useState, type ReactNode } from "react"
import type { Frame } from "@easter-review-desk/domain-schemas/media"
import type { useMarkEditing } from "@/components/review/marks/mark-editor"
import { PictureMarkList } from "@/components/review/marks/picture-mark-list"
import {
  PictureMarkOverlay,
  type MarkerRect,
  type MarkPen,
} from "@/components/review/marks/picture-mark-overlay"
import { markersOfFrame, type BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import { pictureMarks } from "@easter-review-desk/review-state/lib/mark-view"

export function FramePicture({
  review,
  frame,
  editing,
  pen,
  draft,
  markEditing,
  onDraw,
  onPictureSettled,
  buttons,
  form,
}: {
  review: BatchReview
  frame: Frame
  editing: boolean
  pen: MarkPen
  draft: (MarkerRect & MarkPen) | null
  markEditing: ReturnType<typeof useMarkEditing>
  onDraw: (rect: MarkerRect | null) => void
  onPictureSettled: () => void
  buttons: ReactNode
  form: ReactNode
}) {
  const { t } = useTranslation("web")
  const [selectedId, setSelectedId] = useState<string>()
  const marks = pictureMarks(markersOfFrame(review, frame.id))
  const label = t("editors.frame", { page: frame.page, width: frame.shot.width })
  const waiting = review.status === "waiting-user"
  return (
    <>
      <div className="relative" style={{ maxWidth: frame.shot.width }}>
        <img
          src={frame.shot.src}
          alt={label}
          className="block w-full"
          onLoad={onPictureSettled}
          onError={onPictureSettled}
        />
        <PictureMarkOverlay
          marks={marks}
          label={label}
          selectedId={selectedId}
          onSelect={setSelectedId}
          drawing={editing}
          pen={pen}
          draft={draft}
          onFinish={onDraw}
        />
      </div>
      {waiting && <div className="flex flex-wrap gap-2">{buttons}</div>}
      {form}
      <PictureMarkList
        rows={marks.map((marker) => ({ marker }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        emptyText={t("editors.batch.noMarks")}
        editReviewId={waiting ? review.id : undefined}
        editing={markEditing}
      />
    </>
  )
}
