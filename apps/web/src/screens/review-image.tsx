import { useTranslation } from "@easter-review-desk/i18n/react"
import { reportMarkError } from "@easter-review-desk/review-state/components/review/marks/mark-error"
import { toast } from "@/components/ui/toast"
import { config } from "@easter-review-desk/review-state/config"
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  MarkActionsProvider,
  useMarkActions,
  type MarkActions,
} from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import { PictureMarkList } from "@/components/review/marks/picture-mark-list"
import { ImageToolbar } from "@/components/review/image/image-toolbar"
import type { ImageSize, ImageView } from "@easter-review-desk/review-state/image-toolbar-model"
import { ImageViews } from "@/components/review/image/image-views"
import { ImageWarnings } from "@/components/review/image/image-warnings"
import { deleteReviewMark } from "@easter-review-desk/review-state/components/review/image/review-mark-api"
import {
  useImageMarks,
  type ImageMarks,
} from "@easter-review-desk/review-state/components/review/image/use-image-marks"
import { ReviewFrame } from "@/components/review/review-frame"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import {
  availableWidths,
  formScrollShift,
  frameUncoverShift,
  shotAt,
  startWidth,
  viewShowsMarks,
  type ImageReview,
} from "@easter-review-desk/review-state/lib/image-view"
import type { Side } from "@easter-review-desk/domain-schemas/media"

const viewport = "[data-slot=scroll-area-viewport]"

function resetAncestorScroll(element: HTMLElement) {
  let view = element.closest<HTMLElement>(viewport)
  while (view) {
    view.scrollTop = 0
    view.scrollLeft = 0
    view = view.parentElement?.closest<HTMLElement>(viewport) ?? null
  }
}

// Scrolls the one case the browser's scroll anchoring leaves out, see `formScrollShift`. Then slides the
// pictures down when the form would cover the frame it belongs to, see `frameUncoverShift`, again whenever
// the form or the pictures change size under an open draft.
function keepViewStill(card: HTMLDivElement | null) {
  const above = card?.previousElementSibling
  const below = card?.nextElementSibling
  if (!card || !above || !below) return
  let view = card.closest<HTMLElement>(viewport)
  while (view && view.scrollHeight <= view.clientHeight)
    view = view.parentElement?.closest<HTMLElement>(viewport) ?? null
  if (!view) return
  const scroller = view
  const shift = () =>
    formScrollShift({
      aboveBottom: above.getBoundingClientRect().bottom,
      viewTop: scroller.getBoundingClientRect().top,
      formTop: card.getBoundingClientRect().top,
      belowTop: below.getBoundingClientRect().top,
    })
  const uncover = () => {
    const frame = card.parentElement?.querySelector("[data-mark-draft]")
    if (frame)
      scroller.scrollTop -= frameUncoverShift({
        frameTop: frame.getBoundingClientRect().top,
        formBottom: card.getBoundingClientRect().bottom,
      })
  }
  scroller.scrollTop += shift()
  uncover()
  const resized = new ResizeObserver(uncover)
  resized.observe(card)
  const pictures = card.parentElement?.querySelector('[data-testid="image-views"]')
  if (pictures) resized.observe(pictures)
  return () => {
    resized.disconnect()
    scroller.scrollTop -= shift()
  }
}

function ImageDraft({
  sides,
  width,
  marks,
  viewerRef,
}: {
  sides: Side[]
  width: number
  marks: ImageMarks
  viewerRef: RefObject<HTMLDivElement | null>
}) {
  const { t } = useTranslation("web")
  const focusNote = useCallback(
    (node: HTMLTextAreaElement | null) => node?.focus({ preventScroll: true }),
    []
  )
  const draftSide = sides.find((side) => side.id === marks.draft?.sideId)
  if (!marks.canDraw || !marks.drawing || !marks.draft || !draftSide)
    return null
  // The toggle may be scrolled out of the view, and the view stays on the picture.
  function restoreFocus() {
    viewerRef.current
      ?.querySelector<HTMLButtonElement>("[data-image-draw-toggle]")
      ?.focus({ preventScroll: true })
  }
  return (
    // Stuck to the top of the scrolled view, so a frame drawn low on a tall picture stays on screen with its form.
    <Card
      ref={keepViewStill}
      data-testid="image-draft-card"
      size="sm"
      className="sticky top-0 z-10"
    >
      <CardHeader>
        <CardTitle>{t("editors.image.draft", { label: draftSide.label, width })}</CardTitle>
      </CardHeader>
      <CardContent>
        <PictureMarkForm
          noteRef={focusNote}
          color={marks.draft.color}
          setColor={marks.setColor}
          shape={marks.draft.shape}
          setShape={marks.setShape}
          note={marks.draft.note}
          setNote={marks.setNote}
          disabled={marks.saving}
          canSave={!marks.saving}
          onSave={() => {
            void marks.save().then((saved) => {
              if (saved) restoreFocus()
            })
          }}
          onCancel={() => {
            restoreFocus()
            marks.toggleDrawing(false)
          }}
        />
      </CardContent>
    </Card>
  )
}

function ImageList({
  review,
  sides,
  marks,
}: {
  review: ImageReview
  sides: Side[]
  marks: ImageMarks
}) {
  const { t } = useTranslation("web")
  const outerActions = useMarkActions()
  const actions: MarkActions = {
    updateMark: (reviewId, markerId, change) => {
      outerActions.updateMark(reviewId, markerId, change)
    },
    deleteMark: (reviewId, markerId) => {
      void deleteReviewMark(reviewId, markerId)
        .then(() => {
          marks.remove(markerId)
        })
        .catch((error: unknown) => {
          reportMarkError(toast, "deleteFailed", error)
        })
    },
  }
  const rows = sides
    .flatMap((side) =>
      marks.bySide[side.id].map((marker) => ({ marker, label: side.label }))
    )
    .sort((a, b) => a.marker.n - b.marker.n)
  return (
    <MarkActionsProvider actions={actions}>
      <PictureMarkList
        rows={rows}
        selectedId={marks.selectedId}
        onSelect={marks.select}
        emptyText={t("review.imageEmpty")}
        editReviewId={review.status === "waiting-user" ? review.id : undefined}
      />
    </MarkActionsProvider>
  )
}

function useCancelDrawing(
  marks: ImageMarks,
  viewerRef: RefObject<HTMLDivElement | null>
) {
  function cancel() {
    marks.toggleDrawing(false)
    viewerRef.current
      ?.querySelector<HTMLButtonElement>("[data-image-draw-toggle]")
      ?.focus({ preventScroll: true })
  }
  useScreenKeys(marks.drawing ? { Escape: cancel } : {})
}

function ImageViewer({ review }: { review: ImageReview }) {
  const viewerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(() => startWidth(review))
  const [view, setView] = useState<ImageView>(
    review.sides.length === 1 && !viewShowsMarks(config.image.layout) ? "side" : config.image.layout
  )
  const [size, setSize] = useState<ImageSize>(config.image.zoom)
  const marks = useImageMarks(review, width, view, toast)
  useCancelDrawing(marks, viewerRef)
  // ReviewFrame sits outside the review key, so reset its scroll offset when switching reviews.
  useLayoutEffect(() => {
    if (viewerRef.current) resetAncestorScroll(viewerRef.current)
  }, [])
  const sides = [...review.sides].sort((a, b) => a.id.localeCompare(b.id))
  const shownSides =
    !viewShowsMarks(view) &&
    sides.length === 2 &&
    sides.some((side) => !shotAt(side, width))
      ? []
      : sides
  return (
    <div
      ref={viewerRef}
      data-testid="image-viewer"
      className="flex min-w-0 flex-col gap-4 p-4"
    >
      <ImageToolbar
        widths={availableWidths(review)}
        width={width}
        setWidth={(value) => {
          if (width === value) return
          marks.select(undefined)
          setWidth(value)
        }}
        paired={sides.length === 2}
        view={view}
        setView={(value) => {
          if (view === value) return
          marks.toggleDrawing(false)
          setView(value)
        }}
        size={size}
        setSize={setSize}
        draftOpen={marks.draft !== null}
        marks={marks}
      />
      <ImageDraft
        sides={sides}
        width={width}
        marks={marks}
        viewerRef={viewerRef}
      />
      <ImageWarnings sides={shownSides} width={width} />
      <ImageViews
        sides={sides}
        width={width}
        view={view}
        size={size}
        marks={marks}
      />
      <ImageList review={review} sides={sides} marks={marks} />
    </div>
  )
}

export function ReviewImageScreen({ review }: { review: ImageReview }) {
  return (
    <ReviewFrame review={review} panel={<ReviewSidePanel review={review} />}>
      <ImageViewer key={review.id} review={review} />
    </ReviewFrame>
  )
}
