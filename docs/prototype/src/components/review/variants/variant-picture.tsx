import { useReportDraft } from "@/components/review/leave-guard"
import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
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
import { useDesk } from "@/lib/desk-context"
import { defaultMarkColor } from "@/lib/mark-colors"
import type { MarkColor, MarkShape } from "@/lib/types"
import { draftAfterDrag } from "@/lib/image-view"
import { markersOfOption, pictureMarks } from "@/lib/mark-view"
import type { Option, Shot, VariantsReview } from "@/lib/types"
import type { VariantMarkControls } from "./variant-dialog"

type PictureOption = Option & { shot: Shot }

function Comparison({
  current,
  option,
}: {
  current: Shot
  option: PictureOption
}) {
  const ratio = Math.max(
    current.height / current.measuredWidth,
    option.shot.height / option.shot.measuredWidth
  )
  return (
    <CompareSlider
      aria-label="Képek összehasonlítása"
      style={{ aspectRatio: `${1 / ratio}` }}
    >
      <CompareSliderAfter>
        <img src={current.src} alt="" className="w-full" />
      </CompareSliderAfter>
      <CompareSliderBefore>
        <img src={option.shot.src} alt="" className="w-full" />
      </CompareSliderBefore>
      <CompareSliderLabel side="before">Mostani állapot</CompareSliderLabel>
      <CompareSliderLabel side="after">{option.label}</CompareSliderLabel>
      <CompareSliderHandle />
    </CompareSlider>
  )
}

function useVariantMarks(
  review: VariantsReview,
  option: PictureOption,
  cancelRef: RefObject<VariantMarkControls | null>
) {
  const { dispatch } = useDesk()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const [drawing, setDrawing] = useState(false)
  const [draft, setDraft] = useState<
    (MarkerRect & { note: string; color: MarkColor; shape: MarkShape }) | null
  >(null)
  const [selectedId, setSelectedId] = useState<string>()
  const marks = pictureMarks(markersOfOption(review, option.id))
  const canDraw = review.status === "waiting-user"
  const active = drawing && canDraw
  useReportDraft(active && draft ? "draft" : null)
  function finish() {
    setDraft(null)
    setDrawing(false)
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
    dispatch({
      type: "add-marker",
      reviewId: review.id,
      marker: { ...draft, optionId: option.id },
    })
    finish()
  }
  return {
    toggleRef,
    setDrawing,
    draft,
    setDraft,
    selectedId,
    setSelectedId,
    marks,
    canDraw,
    reviewId: review.id,
    active,
    finish,
    save,
  }
}

function VariantNotes({
  state,
}: {
  state: ReturnType<typeof useVariantMarks>
}) {
  const focusNote = useCallback(
    (node: HTMLTextAreaElement | null) => node?.focus(),
    []
  )
  const {
    active,
    draft,
    setDraft,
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
          setColor={(color) =>
            setDraft((current) => current && { ...current, color })
          }
          note={draft.note}
          shape={draft.shape}
          setShape={(shape) =>
            setDraft((current) => current && { ...current, shape })
          }
          setNote={(note) =>
            setDraft((current) => current && { ...current, note })
          }
          onSave={save}
          onCancel={finish}
        />
      )}
      <PictureMarkList
        rows={marks.map((marker) => ({ marker }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        emptyText="Ehhez a változathoz nincs jelölés"
        editReviewId={state.canDraw ? state.reviewId : undefined}
      />
    </>
  )
}

export function VariantPicture({
  review,
  option,
  cancelRef,
}: {
  review: VariantsReview
  option: PictureOption
  cancelRef: RefObject<VariantMarkControls | null>
}) {
  const state = useVariantMarks(review, option, cancelRef)
  const {
    toggleRef,
    setDrawing,
    draft,
    setDraft,
    selectedId,
    setSelectedId,
    marks,
    canDraw,
    active,
  } = state
  return (
    <div className="flex flex-col gap-4">
      <Toggle
        ref={toggleRef}
        variant="outline"
        pressed={active}
        disabled={!canDraw}
        onPressedChange={(pressed) => {
          setDrawing(pressed)
          setDraft(null)
        }}
      >
        Jelölés rajzolása
      </Toggle>
      {active || !review.current ? (
        <div className="relative">
          <img
            src={option.shot.src}
            alt={option.label}
            className="block w-full"
          />
          <PictureMarkOverlay
            marks={marks}
            label={option.label}
            selectedId={selectedId}
            onSelect={setSelectedId}
            drawing={active}
            draft={draft}
            onFinish={(rect) =>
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
          />
        </div>
      ) : (
        <Comparison current={review.current} option={option} />
      )}
      <VariantNotes state={state} />
    </div>
  )
}
