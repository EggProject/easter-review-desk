import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import { PictureMarkList } from "@/components/review/marks/picture-mark-list"
import {
  ImageToolbar,
  type ImageSize,
  type ImageView,
} from "@/components/review/image/image-toolbar"
import { ImageViews } from "@/components/review/image/image-views"
import { ImageWarnings } from "@/components/review/image/image-warnings"
import {
  useImageMarks,
  type ImageMarks,
} from "@/components/review/image/use-image-marks"
import { ReviewFrame } from "@/components/review/review-frame"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import {
  availableWidths,
  shotAt,
  startWidth,
  uncoverPlan,
  viewShowsMarks,
  type ImageReview,
} from "@/lib/image-view"
import type { Side } from "@easter-review-desk-mcp/contract/domain/media"

function findVerticalScroller(element: HTMLElement): HTMLElement | null {
  const viewport = "[data-slot=scroll-area-viewport]"
  const nearest = element.closest<HTMLElement>(viewport)
  let view: HTMLElement | null = nearest
  while (view && view.scrollHeight <= view.clientHeight) {
    view = view.parentElement?.closest<HTMLElement>(viewport) ?? null
  }
  return view ?? nearest
}

function placeCardOverViewer(
  card: HTMLElement,
  viewer: HTMLElement,
  scroller: HTMLElement | null
) {
  const top = scroller ? scroller.getBoundingClientRect().top : 0
  const viewerRect = viewer.getBoundingClientRect()
  const style = getComputedStyle(viewer)
  const padLeft = Number.parseFloat(style.paddingLeft) || 0
  const padRight = Number.parseFloat(style.paddingRight) || 0
  card.style.top = `${String(top)}px`
  card.style.left = `${String(viewerRect.left + padLeft)}px`
  card.style.width = `${String(Math.max(0, viewerRect.width - padLeft - padRight))}px`
}

function ImageDraft({
  sides,
  width,
  marks,
  viewerRef,
  contentRef,
}: {
  sides: Side[]
  width: number
  marks: ImageMarks
  viewerRef: RefObject<HTMLDivElement | null>
  contentRef: RefObject<HTMLDivElement | null>
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const focusNote = useCallback(
    (node: HTMLTextAreaElement | null) => node?.focus({ preventScroll: true }),
    []
  )
  const draftSide = sides.find((side) => side.id === marks.draft?.sideId)
  const active = Boolean(
    marks.canDraw && marks.drawing && marks.draft && draftSide
  )
  const draftSideId = marks.draft?.sideId
  const draftX = marks.draft?.x
  const draftY = marks.draft?.y
  const draftW = marks.draft?.w
  const draftH = marks.draft?.h

  useLayoutEffect(() => {
    const card = cardRef.current
    const viewer = viewerRef.current
    const content = contentRef.current
    if (!active || !card || !viewer || !content) return
    const scroller = findVerticalScroller(viewer)
    placeCardOverViewer(card, viewer, scroller)
    const frame = viewer.querySelector("[data-mark-draft]")
    if (frame) {
      const plan = uncoverPlan({
        frameTop: frame.getBoundingClientRect().top,
        formBottom: card.getBoundingClientRect().bottom,
        scrollTop: scroller?.scrollTop ?? 0,
      })
      if (scroller && plan.scrollDelta > 0) {
        scroller.scrollTop -= plan.scrollDelta
      }
      if (plan.spacer > 0) {
        const currentSpacer = Number.parseFloat(content.style.paddingTop) || 0
        content.style.paddingTop = `${String(currentSpacer + plan.spacer)}px`
      }
    }
    const observer = new ResizeObserver(() => {
      placeCardOverViewer(card, viewer, scroller)
    })
    observer.observe(viewer)
    if (scroller) observer.observe(scroller)
    return () => {
      observer.disconnect()
      // The spacer stays: a spacer is only needed when the scroller is already at its top,
      // so there is no scroll room to trade it for, and clearing it would move the picture on close.
    }
  }, [
    active,
    viewerRef,
    contentRef,
    draftSideId,
    draftX,
    draftY,
    draftW,
    draftH,
    width,
  ])

  if (!active || !marks.draft || !draftSide) return null
  // The toggle may be scrolled out of the view, and the view stays on the picture.
  function restoreFocus() {
    viewerRef.current
      ?.querySelector<HTMLButtonElement>("[data-image-draw-toggle]")
      ?.focus({ preventScroll: true })
  }
  return (
    // Fixed to the top of the scrolled view so the picture stays still on open and close unless uncovering a frame.
    <Card
      ref={cardRef}
      data-testid="image-draft-card"
      size="sm"
      className="fixed z-10"
    >
      <CardHeader>
        <CardTitle>{`${draftSide.label} · ${String(width)} px`}</CardTitle>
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
  const rows = sides
    .flatMap((side) =>
      marks.bySide[side.id].map((marker) => ({ marker, label: side.label }))
    )
    .sort((a, b) => a.marker.n - b.marker.n)
  return (
    <PictureMarkList
      rows={rows}
      selectedId={marks.selectedId}
      onSelect={marks.select}
      emptyText="Ezen a szélességen nincs jelölés"
      editReviewId={review.status === "waiting-user" ? review.id : undefined}
    />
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
  const contentRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(() => startWidth(review))
  const [view, setView] = useState<ImageView>("side")
  const [size, setSize] = useState<ImageSize>("fit")
  const marks = useImageMarks(review, width, view)
  useCancelDrawing(marks, viewerRef)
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
      <div ref={contentRef} className="flex min-w-0 flex-col gap-4">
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
      <ImageDraft
        sides={sides}
        width={width}
        marks={marks}
        viewerRef={viewerRef}
        contentRef={contentRef}
      />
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
