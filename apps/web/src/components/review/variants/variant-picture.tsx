import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import { useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import { PictureMarkList } from "@/components/review/marks/picture-mark-list"
import {
  PictureMarkOverlay,
  type MarkerRect,
} from "@/components/review/marks/picture-mark-overlay"
import {
  CompareSlider,
  CompareSliderAfter,
  CompareSliderBefore,
  CompareSliderHandle,
  CompareSliderLabel,
} from "@/components/ui/compare-slider"
import { Toggle } from "@/components/ui/toggle"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { pictureMarks } from "@easter-review-desk/review-state/lib/mark-view"
import { draftAfterDrag } from "@easter-review-desk/review-state/lib/mark-view-drag"
import type {
  MarkColor,
  MarkShape,
} from "@easter-review-desk/domain-schemas/mark"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import type { Option } from "@easter-review-desk/domain-schemas/review"
import type { VariantMarkControls } from "@easter-review-desk/review-state/variant-mark-controls"
import { markersOfOption, type OptionMarkDraft } from "./variant-marks"
import type { VariantsReview } from "./variants-review"

type PictureOption = Option & { shot: Shot }
type PictureDraft = MarkerRect & {
  note: string
  color: MarkColor
  shape: MarkShape
}

function Comparison({
  current,
  option,
}: {
  current: Shot
  option: PictureOption
}) {
  const { t } = useTranslation("web")
  const ratio = Math.max(
    current.height / current.measuredWidth,
    option.shot.height / option.shot.measuredWidth
  )
  return (
    <CompareSlider
      {...config.comparison}
      aria-label={t("editors.variants.compare")}
      style={{ aspectRatio: String(1 / ratio) }}
    >
      <CompareSliderAfter>
        <img src={current.src} alt="" className="w-full" />
      </CompareSliderAfter>
      <CompareSliderBefore>
        <img src={option.shot.src} alt="" className="w-full" />
      </CompareSliderBefore>
      <CompareSliderLabel side="before">{t("editors.variants.current")}</CompareSliderLabel>
      <CompareSliderLabel side="after">{option.label}</CompareSliderLabel>
      <CompareSliderHandle />
    </CompareSlider>
  )
}

function useVariantMarks(
  review: VariantsReview,
  option: PictureOption,
  cancelRef: RefObject<VariantMarkControls | null>,
  saveMark: (draft: OptionMarkDraft) => Promise<boolean>
) {
  const toggleRef = useRef<HTMLButtonElement>(null)
  const [drawing, setDrawing] = useState(false)
  const [draft, setDraft] = useState<PictureDraft | null>(null)
  const [selectedId, setSelectedId] = useState<string>()
  const [saving, setSaving] = useState(false)
  // Binds an async save to its draft so a cancelled draft never inherits the lock or the old result.
  const draftVersionRef = useRef(0)
  const marks = pictureMarks(markersOfOption(review, option.id))
  const canDraw = review.status === "waiting-user"
  const active = drawing && canDraw
  useReportDraft(active && draft ? "draft" : null)
  function discardDraft() {
    draftVersionRef.current += 1
    setSaving(false)
    setDraft(null)
  }
  function toggleDrawing(pressed: boolean) {
    discardDraft()
    setDrawing(pressed)
  }
  function finish() {
    toggleDrawing(false)
    toggleRef.current?.focus()
  }
  useEffect(() => {
    cancelRef.current = {
      cancel() {
        if (!active) return false
        finish()
        return true
      },
      isMarking: () => active,
    }
    return () => {
      cancelRef.current = null
    }
  })
  function save() {
    if (!active || !draft?.note.trim()) return
    const version = draftVersionRef.current
    setSaving(true)
    void saveMark({ ...draft, optionId: option.id })
      .then((saved) => {
        if (saved && draftVersionRef.current === version) finish()
      })
      .finally(() => {
        if (draftVersionRef.current === version) setSaving(false)
      })
  }
  return {
    toggleRef,
    toggleDrawing,
    draft,
    setDraft,
    selectedId,
    setSelectedId,
    marks,
    canDraw,
    reviewId: review.id,
    active,
    saving,
    finish,
    save,
  }
}

function VariantNotes({
  state,
}: {
  state: ReturnType<typeof useVariantMarks>
}) {
  const { t } = useTranslation("web")
  const focusNote = useCallback(
    (node: HTMLTextAreaElement | null) => node?.focus(),
    []
  )
  const {
    active,
    draft,
    setDraft,
    saving,
    finish,
    save,
    marks,
    selectedId,
    setSelectedId,
  } = state
  return (
    <>
      {active && draft && (
        <PictureMarkForm
          noteRef={focusNote}
          color={draft.color}
          setColor={(color) => {
            setDraft((current) => current && { ...current, color })
          }}
          note={draft.note}
          shape={draft.shape}
          setShape={(shape) => {
            setDraft((current) => current && { ...current, shape })
          }}
          setNote={(note) => {
            setDraft((current) => current && { ...current, note })
          }}
          disabled={saving}
          canSave={!saving}
          onSave={save}
          onCancel={finish}
        />
      )}
      <PictureMarkList
        rows={marks.map((marker) => ({ marker }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        emptyText={t("editors.variants.noMarks")}
        editReviewId={state.canDraw ? state.reviewId : undefined}
      />
    </>
  )
}

export function VariantPicture({
  review,
  option,
  cancelRef,
  saveMark,
}: {
  review: VariantsReview
  option: PictureOption
  cancelRef: RefObject<VariantMarkControls | null>
  saveMark: (draft: OptionMarkDraft) => Promise<boolean>
}) {
  const { t } = useTranslation("web")
  const state = useVariantMarks(review, option, cancelRef, saveMark)
  const {
    toggleRef,
    toggleDrawing,
    draft,
    setDraft,
    selectedId,
    setSelectedId,
    marks,
    canDraw,
    active,
    saving,
  } = state
  return (
    <div className="flex flex-col gap-4">
      <Toggle
        ref={toggleRef}
        variant="outline"
        pressed={active}
        disabled={!canDraw}
        onPressedChange={toggleDrawing}
      >
        {t("editors.mark.draw")}
      </Toggle>
      <div className="relative" data-variant-picture>
        {active || !review.current ? (
          <>
            <img
              src={option.shot.src}
              alt={option.label}
              width={option.shot.measuredWidth}
              height={option.shot.height}
              className="block h-auto w-full"
            />
            <PictureMarkOverlay
              marks={marks}
              label={option.label}
              selectedId={selectedId}
              onSelect={setSelectedId}
              drawing={active}
              draft={draft}
              onFinish={
                saving
                  ? undefined
                  : (rect) => {
                      setDraft((current) => {
                        const next = draftAfterDrag(current, rect)
                        return (
                          next && {
                            ...next,
                            color: current?.color ?? defaultMarkColor,
                            shape: current?.shape ?? "rect",
                          }
                        )
                      })
                    }
              }
            />
          </>
        ) : (
          <Comparison current={review.current} option={option} />
        )}
      </div>
      <VariantNotes state={state} />
    </div>
  )
}
