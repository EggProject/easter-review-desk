import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { useTranslation } from "@easter-review-desk/i18n/react"
import { MarkActionsProvider, type MarkActions } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import {
  applyMarkChange,
  SAMPLE_DRAFT,
  SAMPLE_MARKERS,
  SAMPLE_PICTURE_WIDTH,
  SAMPLE_REVIEW_ID,
  sampleMarkLabels,
} from "@easter-review-desk/test-fixtures/browser/review-marks-samples"
import { useMemo, useState } from "react"
import { PictureMarkList } from "../src/components/review/marks/picture-mark-list"
import { PictureMarkOverlay } from "../src/components/review/marks/picture-mark-overlay"
import { PixelWidth } from "../src/components/review/pixel-width"
import { Toggle } from "../src/components/ui/toggle"
import { ReferenceProviders } from "./reference-review.tsx"

type SampleDraft = typeof SAMPLE_DRAFT

export function ReferenceMarks() {
  const { t } = useTranslation("web")
  const labels = sampleMarkLabels(t)
  const [marks, setMarks] = useState<Marker[]>(() =>
    SAMPLE_MARKERS.map((marker) => ({ ...marker }))
  )
  const [selectedId, setSelectedId] = useState<string>()
  const [drawing, setDrawing] = useState(false)
  const [draft, setDraft] = useState<SampleDraft>(() => ({ ...SAMPLE_DRAFT }))
  const actions = useMemo<MarkActions>(
    () => ({
      updateMark(reviewId, markerId, change) {
        if (reviewId !== SAMPLE_REVIEW_ID) return
        setMarks((current) =>
          current.map((marker) =>
            marker.id === markerId ? applyMarkChange(marker, change) : marker
          )
        )
      },
      deleteMark(reviewId, markerId) {
        if (reviewId !== SAMPLE_REVIEW_ID) return
        setMarks((current) =>
          current.filter((marker) => marker.id !== markerId)
        )
      }
    }),
    []
  )
  return (
    <ReferenceProviders>
      <MarkActionsProvider actions={actions}>
        <main className="control-examples">
          <div className="control-example-group">
            <div data-example="picture-mark-overlay">
              <div className="control-example-picture">
                <PictureMarkOverlay
                  marks={marks}
                  draft={draft}
                  drawing={drawing}
                  label={labels.picture}
                  onSelect={setSelectedId}
                  {...(selectedId === undefined ? {} : { selectedId })}
                  onFinish={(rect) => {
                    if (rect !== null) {
                      setDraft({
                        x: rect.x,
                        y: rect.y,
                        w: rect.w,
                        h: rect.h,
                        color: SAMPLE_DRAFT.color,
                        shape: SAMPLE_DRAFT.shape
                      })
                    }
                  }}
                />
              </div>
              <div className="control-example-line">
                <span data-example="pixel-width">
                  <PixelWidth width={SAMPLE_PICTURE_WIDTH} />
                </span>
                <Toggle
                  variant="outline"
                  pressed={drawing}
                  onPressedChange={(pressed) => {
                    setDrawing(pressed)
                  }}
                >
                  {labels.draw}
                </Toggle>
              </div>
            </div>
            <div data-example="picture-mark-list">
              <PictureMarkList
                rows={marks.map(marker => ({ marker }))}
                onSelect={setSelectedId}
                emptyText={labels.list.empty}
                editReviewId={SAMPLE_REVIEW_ID}
                {...(selectedId === undefined ? {} : { selectedId })}
              />
            </div>
          </div>
        </main>
      </MarkActionsProvider>
    </ReferenceProviders>
  )
}
