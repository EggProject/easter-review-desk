import { useTranslation } from "@easter-review-desk/i18n/react"
import { reportMarkError } from "@easter-review-desk/review-state/components/review/marks/mark-error"
import { toast } from "@/components/ui/toast"
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { cn } from "cn"
import { cancelHtmlDrawing } from "@/components/review/html/cancel-html-drawing"
import { HtmlBadge } from "@/components/review/html/html-badge"
import { HtmlFrame, resolveHtmlEntryUrl, type HtmlFrameHandle } from "@/components/review/html/html-frame"
import { HtmlMarkList } from "@/components/review/html/html-mark-list"
import { HtmlMarkForm } from "@/components/review/html/html-mark-form"
import { HtmlMarkToolbar } from "@/components/review/html/html-mark-toolbar"
import { HtmlSchemeProvider } from "@/components/review/html/html-scheme"
import { OpenInTabButton } from "@/components/review/html/open-in-tab"
import type { HtmlDraft } from "@easter-review-desk/review-state/html-draft"
import { mergedWidths, useHtmlMarks } from "@/components/review/html/use-html-marks"
import type { HtmlFrameMarks } from "@/components/review/html/use-html-frame"
import { useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import { ReviewFrame } from "@/components/review/review-frame"
import { deleteReviewMark, editReviewMark, saveReviewMark } from "@easter-review-desk/review-state/components/review/image/review-mark-api"
import { useRefreshedMarkers } from "@easter-review-desk/review-state/components/review/image/use-refreshed-markers"
import { MarkActionsProvider, type MarkActions } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { useLowerPanel } from "@easter-review-desk/review-state/components/review/review-lower-panel"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useWideLayout } from "@easter-review-desk/review-state/hooks/use-min-width"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import type { Review } from "@easter-review-desk/review-state/lib/types"
import { marksOnPage } from "@easter-review-desk/review-state/lib/html-marks"
import type { HtmlPaneEntries } from "@easter-review-desk/desk-navigation/lib/navigation/html-entries"
import type { HtmlPane } from "@easter-review-desk/domain-schemas/media"

const paneLayout = { side: "side", stack: "stack" } satisfies Record<string, "side" | "stack">

export type HtmlReview = Extract<Review, { kind: "html" }>

function HtmlPaneView({
  pane,
  width,
  src,
  frameMarks,
  attachFrame,
}: {
  pane: HtmlPane
  width: number | "fit"
  src: string | undefined
  frameMarks: HtmlFrameMarks | undefined
  attachFrame: ReturnType<typeof useHtmlMarks>["attachFrame"]
}) {
  const ref = useCallback((handle: HtmlFrameHandle | null) => { attachFrame(pane.id, handle) }, [attachFrame, pane.id])
  return (
    <div
      data-html-pane={pane.id}
      className="flex min-w-0 flex-col gap-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2>{pane.label}</h2>
        <HtmlBadge bundle={pane.bundle} />
        <OpenInTabButton src={src} label={pane.label} />
      </div>
      <HtmlFrame src={src} title={pane.label} width={width} marks={frameMarks} ref={ref} />
    </div>
  )
}

function HtmlViewer({
  review,
  htmlOrigin,
  entries,
  lowerContent,
  onDraftChange,
}: {
  review: HtmlReview
  htmlOrigin: string
  entries: HtmlPaneEntries
  lowerContent?: ReactNode
  onDraftChange?: (draft: HtmlDraft | undefined) => void
}) {
  const { t } = useTranslation("web")
  const [stacked, setStacked] = useState(false)
  const wide = useWideLayout()
  const lowerPanel = useLowerPanel()
  const widths = mergedWidths(review.panes.flatMap(({ bundle }) => bundle.widths))
  const marks = useHtmlMarks(widths, onDraftChange)
  const { markers: reviewMarkers, startSave, acknowledge, replace, remove } = useRefreshedMarkers(review.markers)
  const toggle = useRef<HTMLButtonElement>(null)
  const canDraw = review.status === "waiting-user"
  const picking = canDraw && marks.picking
  useReportDraft(picking && marks.draft ? "draft" : null)
  useLayoutEffect(() => {
    if (!canDraw && marks.picking) marks.changeDrawing(false)
  }, [canDraw, marks])

  const cancelDrawing = () => { cancelHtmlDrawing(marks.changeDrawing, toggle) }
  useScreenKeys(picking ? { Escape: cancelDrawing } : {})

  const isSideBySide = wide && review.panes.length === 2 && !stacked
  const latestRound = review.rounds.at(-1)?.n
  const panes = review.panes.map((pane) => {
    const entry = entries[pane.id]
    const src = entry === undefined || latestRound === undefined
      ? undefined
      : resolveHtmlEntryUrl({
          entryUrl: entry.url,
          entryPath: entry.path,
          htmlOrigin,
          reviewId: review.id,
          round: latestRound,
        })
    return {
      pane, entry, src, status: marks.statuses[pane.id],
      markers: reviewMarkers.filter((marker) => (marker.sideId ?? "a") === pane.id),
    }
  })
  const draft = marks.draft
  const draftPane = panes.find(({ pane }) => pane.id === draft?.sideId)
  function save() {
    if (!draft || !canDraw) return
    void marks.capture.save(draft, async (input) => {
      const started = startSave()
      try {
        const saved = await saveReviewMark(review.id, { ...input, kind: "html", author: "user", sideId: draft.sideId })
        acknowledge(saved, started)
        return true
      } catch (error) {
        reportMarkError(toast, "markFailed", error)
        return false
      }
    }, cancelDrawing)
  }
  const rows = panes.flatMap(({ pane, entry, status, markers }) => entry && status
    ? marksOnPage(markers, entry.path, status.page).map((marker) => ({ pane, marker, status: status.viewport }))
    : []).sort((a, b) => a.marker.n - b.marker.n)
  const actions: MarkActions = {
    updateMark(reviewId, markerId, change) {
      void editReviewMark(reviewId, markerId, change).then(replace).catch((error: unknown) => {
        reportMarkError(toast, "markFailed", error)
      })
    },
    deleteMark(reviewId, markerId) {
      void deleteReviewMark(reviewId, markerId).then(() => { remove(markerId) }).catch((error: unknown) => {
        reportMarkError(toast, "deleteFailed", error)
      })
    },
  }
  const lower = lowerContent ?? (
    <MarkActionsProvider actions={actions}>
      <HtmlMarkList rows={rows} paired={panes.length === 2} selectedId={marks.selectedId}
        selectionDisabled={marks.selectionDisabled} pictureDisabled={marks.capture.pending} onSelect={marks.select}
        editReviewId={canDraw ? review.id : undefined} />
    </MarkActionsProvider>
  )

  return (
    <div
      data-testid="html-viewer"
      className="flex min-w-0 flex-col gap-4 p-4"
    >
      <HtmlMarkToolbar marks={marks} canDraw={canDraw} picking={picking} toggleRef={toggle}
        hasDocument={panes.some(({ src }) => src !== undefined)}
        onDrawingChange={(pressed) => { marks.changeDrawing(pressed, review.panes[0]?.id) }}>
        {wide && review.panes.length === 2 && (
          <ToggleGroup
            aria-label={t("review.layout")}
            value={[stacked ? paneLayout.stack : paneLayout.side]}
            onValueChange={(values) => {
              if (values[0]) setStacked(values[0] === paneLayout.stack)
            }}
            variant="outline"
          >
            <ToggleGroupItem value={paneLayout.side}>{t("review.side")}</ToggleGroupItem>
            <ToggleGroupItem value={paneLayout.stack}>{t("review.stack")}</ToggleGroupItem>
          </ToggleGroup>
        )}
      </HtmlMarkToolbar>
      <div
        data-testid="html-panes"
        data-layout={isSideBySide ? paneLayout.side : paneLayout.stack}
        className={cn("grid gap-4", isSideBySide && "grid-cols-2")}
      >
        {panes.map(({ pane, entry, markers, src }) => {
          const frameMarks = entry && latestRound !== undefined ? {
            entryPath: entry.path, reviewId: review.id, round: latestRound, bundle: pane.bundle,
            markers, selectedId: marks.selectedId,
            draft: marks.draft?.sideId === pane.id ? marks.draft.mark : undefined,
            capturing: marks.draft?.sideId === pane.id && marks.capture.pending,
            visible: marks.visible, picking,
            onStatus: (status) => { marks.reportStatus(pane.id, status) },
            onDraft: (draft, page) => marks.reportDraft(pane.id, page, draft),
            onCancel: cancelDrawing,
          } satisfies HtmlFrameMarks : undefined
          return <HtmlPaneView key={pane.id} pane={pane} width={marks.width} src={src}
            frameMarks={frameMarks} attachFrame={marks.attachFrame} />
        })}
      </div>
      {draft && draftPane && (
        <HtmlMarkForm capture={marks.capture} label={draftPane.pane.label} width={draft.mark.width}
          onSave={save} onCancel={cancelDrawing} />
      )}
      <p className="text-sm text-muted-foreground">
        {t("review.htmlHint")}
      </p>
      {lowerPanel === undefined ? (
          <div data-testid="html-lower-slot">{lower}</div>
        ) : (
          lowerPanel &&
          createPortal(
            <div data-testid="html-lower-slot">{lower}</div>,
            lowerPanel
          )
        )}
    </div>
  )
}

export function ReviewHtmlScreen({
  review,
  htmlOrigin,
  entries,
  panel,
  lowerContent,
  onDraftChange,
}: {
  review: HtmlReview
  htmlOrigin: string
  entries: HtmlPaneEntries
  panel?: ReactNode
  lowerContent?: ReactNode
  onDraftChange?: (draft: HtmlDraft | undefined) => void
}) {
  return (
    <HtmlSchemeProvider key={review.id}>
      <ReviewFrame
        key={review.rounds.at(-1)?.n}
        review={review}
        lowerPanel
        panel={panel ?? <ReviewSidePanel review={review} />}
      >
        <HtmlViewer
          review={review}
          htmlOrigin={htmlOrigin}
          entries={entries}
          lowerContent={lowerContent}
          onDraftChange={onDraftChange}
        />
      </ReviewFrame>
    </HtmlSchemeProvider>
  )
}
