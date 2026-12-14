import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { MarkColorPicker } from "@/components/review/marks/mark-color-picker"
import { MarkShapePicker } from "@/components/review/marks/mark-shape-picker"
import { cancelNoteOnEscape } from "@/components/review/marks/note-escape"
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

function isVerticalScroller(element: HTMLElement): boolean {
  const overflow = getComputedStyle(element).overflowY
  return overflow === "auto" || overflow === "scroll"
}

function findVerticalScroller(element: HTMLElement): HTMLElement | null {
  const viewport = "[data-slot=scroll-area-viewport]"
  let view = element.closest<HTMLElement>(viewport)
  let fallback: HTMLElement | null = null
  while (view) {
    if (isVerticalScroller(view)) {
      if (view.scrollHeight > view.clientHeight) return view
      fallback ??= view
    }
    view = view.parentElement?.closest<HTMLElement>(viewport) ?? null
  }
  return fallback
}

function resetAncestorScroll(element: HTMLElement) {
  const viewport = "[data-slot=scroll-area-viewport]"
  let view = element.closest<HTMLElement>(viewport)
  while (view) {
    view.scrollTop = 0
    view.scrollLeft = 0
    view = view.parentElement?.closest<HTMLElement>(viewport) ?? null
  }
}

function placeCardOverViewer(card: HTMLElement, viewer: HTMLElement) {
  const scroller = findVerticalScroller(viewer)
  const viewTop = scroller ? scroller.getBoundingClientRect().top : 0
  const viewerRect = viewer.getBoundingClientRect()
  const style = getComputedStyle(viewer)
  const padLeft = Number.parseFloat(style.paddingLeft) || 0
  const padRight = Number.parseFloat(style.paddingRight) || 0
  const cardHeight = card.getBoundingClientRect().height
  // Clamp to the viewer's bottom edge so scrolling past the viewer on narrow screens never pins the form over the decision panel.
  const top = Math.min(viewTop, viewerRect.bottom - cardHeight)
  card.style.top = `${String(top)}px`
  card.style.left = `${String(viewerRect.left + padLeft)}px`
  card.style.width = `${String(Math.max(0, viewerRect.width - padLeft - padRight))}px`
}

function ImageDraft({
  sides,
  width,
  size,
  marks,
  viewerRef,
  spacerRef,
  applySpacer,
}: {
  sides: Side[]
  width: number
  size: ImageSize
  marks: ImageMarks
  viewerRef: RefObject<HTMLDivElement | null>
  spacerRef: RefObject<number>
  applySpacer: (nextSpacer: number) => void
}) {
  const noteId = useId()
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
    if (!active || !card || !viewer) return

    function ensureFrameUncovered() {
      if (!card || !viewer) return
      const frame = viewer.querySelector("[data-mark-draft]")
      if (!frame) return
      const scroller = findVerticalScroller(viewer)
      const plan = uncoverPlan({
        frameTop: frame.getBoundingClientRect().top,
        formBottom: card.getBoundingClientRect().bottom,
        scrollTop: scroller?.scrollTop ?? 0,
      })
      if (scroller && plan.scrollDelta > 0) {
        scroller.scrollTop -= plan.scrollDelta
      }
      if (plan.spacer > 0) {
        applySpacer(spacerRef.current + plan.spacer)
      }
    }

    function syncPositionAndClearance() {
      if (!card || !viewer) return
      placeCardOverViewer(card, viewer)
      ensureFrameUncovered()
      placeCardOverViewer(card, viewer)
    }

    syncPositionAndClearance()

    const observer = new ResizeObserver((entries) => {
      // Scrolling consumes spacer padding and shrinks the viewer; only card or picture-area resizes recheck frame clearance.
      if (entries.some((entry) => entry.target !== viewer)) {
        syncPositionAndClearance()
        return
      }
      placeCardOverViewer(card, viewer)
    })
    observer.observe(card)
    observer.observe(viewer)
    const views = viewer.querySelector('[data-testid="image-views"]')
    if (views) observer.observe(views)

    function onScroll(event: Event) {
      if (!card || !viewer) return
      const target = event.target
      if (target instanceof HTMLElement && target.contains(viewer)) {
        placeCardOverViewer(card, viewer)
      }
    }
    const doc = viewer.ownerDocument
    doc.addEventListener("scroll", onScroll, { capture: true, passive: true })

    return () => {
      observer.disconnect()
      doc.removeEventListener("scroll", onScroll, { capture: true })
    }
  }, [
    active,
    viewerRef,
    spacerRef,
    applySpacer,
    draftSideId,
    draftX,
    draftY,
    draftW,
    draftH,
    width,
    size,
  ])

  if (!active || !marks.draft || !draftSide) return null
  // The toggle may be scrolled out of the view, and the view stays on the picture.
  function restoreFocus() {
    viewerRef.current
      ?.querySelector<HTMLButtonElement>("[data-image-draw-toggle]")
      ?.focus({ preventScroll: true })
  }
  return (
    // Fixed to the top of the scrolled view and bounded to the viewer so the picture stays still unless uncovering a frame.
    <Card
      ref={cardRef}
      data-testid="image-draft-card"
      size="sm"
      className="fixed top-0 left-0 z-10"
    >
      <CardHeader>
        <CardTitle>{`${draftSide.label} · ${String(width)} px`}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="flex scroll-mb-4 flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (!marks.saving && marks.draft?.note.trim()) {
              void marks.save().then((saved) => {
                if (saved) restoreFocus()
              })
            }
          }}
        >
          <FieldGroup>
            <Field data-disabled={marks.saving || undefined}>
              <FieldLabel htmlFor={noteId}>Mit látsz itt?</FieldLabel>
              <Textarea
                ref={focusNote}
                id={noteId}
                disabled={marks.saving}
                value={marks.draft.note}
                onChange={(event) => {
                  marks.setNote(event.target.value)
                }}
                onKeyDown={(event) => {
                  cancelNoteOnEscape(event, () => {
                    restoreFocus()
                    marks.toggleDrawing(false)
                  })
                }}
              />
            </Field>
          </FieldGroup>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            {/* Fieldset disables the colour and shape toggle groups uniformly without changing the shared picker API. */}
            <fieldset
              disabled={marks.saving}
              className="flex flex-wrap items-center gap-x-4 gap-y-3"
            >
              <MarkShapePicker
                shape={marks.draft.shape}
                onChange={marks.setShape}
              />
              <MarkColorPicker
                color={marks.draft.color}
                onChange={marks.setColor}
              />
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                disabled={marks.saving || !marks.draft.note.trim()}
              >
                Mentés
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  restoreFocus()
                  marks.toggleDrawing(false)
                }}
              >
                Mégse
              </Button>
            </div>
          </div>
        </form>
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
  const spacerRef = useRef(0)
  const [width, setWidth] = useState(() => startWidth(review))
  const [view, setView] = useState<ImageView>("side")
  const [size, setSize] = useState<ImageSize>("fit")
  const marks = useImageMarks(review, width, view)
  useCancelDrawing(marks, viewerRef)

  const applySpacer = useCallback((nextSpacer: number) => {
    const content = contentRef.current
    const clamped = Math.max(0, nextSpacer)
    spacerRef.current = clamped
    if (content) {
      content.style.paddingTop = clamped > 0 ? `${String(clamped)}px` : ""
    }
  }, [])

  useLayoutEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    // ReviewFrame sits outside the review key, so reset its scroll offset when switching reviews.
    resetAncestorScroll(viewer)

    function handleScroll(event: Event) {
      if (!viewer) return
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      if (target !== findVerticalScroller(viewer)) return
      const scrollTop = target.scrollTop
      const currentSpacer = spacerRef.current
      if (currentSpacer <= 0 || scrollTop <= 0) return
      // Consume the temporary uncover offset before scrolling past it so no blank gap stays at the top.
      const consumed = Math.min(currentSpacer, scrollTop)
      applySpacer(currentSpacer - consumed)
      target.scrollTop = scrollTop - consumed
    }

    const doc = viewer.ownerDocument
    doc.addEventListener("scroll", handleScroll, { capture: true, passive: true })
    return () => {
      doc.removeEventListener("scroll", handleScroll, { capture: true })
    }
  }, [applySpacer])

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
      <ImageDraft
        sides={sides}
        width={width}
        size={size}
        marks={marks}
        viewerRef={viewerRef}
        spacerRef={spacerRef}
        applySpacer={applySpacer}
      />
      <ImageToolbar
        widths={availableWidths(review)}
        width={width}
        setWidth={(value) => {
          if (width === value) return
          applySpacer(0)
          marks.select(undefined)
          setWidth(value)
        }}
        paired={sides.length === 2}
        view={view}
        setView={(value) => {
          if (view === value) return
          applySpacer(0)
          marks.toggleDrawing(false)
          setView(value)
        }}
        size={size}
        setSize={(value) => {
          if (size === value) return
          applySpacer(0)
          setSize(value)
        }}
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
