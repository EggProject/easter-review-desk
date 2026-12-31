import { useCallback, useEffect, useRef, type RefObject } from "react"
import { useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import type { VariantMarkControls } from "@easter-review-desk/review-state/variant-mark-controls"
import { markersOfOption } from "@/components/review/variants/variant-marks"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import { marksOnPage } from "@easter-review-desk/review-state/lib/html-marks"
import type { VariantHtmlEntry } from "@easter-review-desk/desk-navigation/lib/navigation/html-entries"
import type { HtmlBundle, HtmlPane } from "@easter-review-desk/domain-schemas/media"
import type { Option } from "@easter-review-desk/domain-schemas/review"
import { cancelHtmlDrawing } from "./cancel-html-drawing"
import { HtmlFrame, resolveHtmlEntryUrl, type HtmlFrameHandle } from "./html-frame"
import { HtmlMarkList } from "./html-mark-list"
import { HtmlMarkForm } from "./html-mark-form"
import type { HtmlMarkInput } from "./use-html-mark-draft"
import { HtmlMarkToolbar } from "./html-mark-toolbar"
import { OpenInTabButton } from "./open-in-tab"
import type { HtmlFrameMarks } from "./use-html-frame"
import { mergedWidths, useHtmlMarks } from "./use-html-marks"

export function resolveVariantHtmlUrl({
  review,
  htmlOrigin,
  entry,
}: {
  review: VariantsReview
  htmlOrigin: string | undefined
  entry: VariantHtmlEntry | undefined
}): { round: number; entry: VariantHtmlEntry; src: string | undefined } | undefined {
  const round = review.rounds.at(-1)?.n
  if (round === undefined || entry === undefined) return undefined
  return {
    round,
    entry,
    src:
      htmlOrigin === undefined
        ? undefined
        : resolveHtmlEntryUrl({
            entryUrl: entry.url,
            entryPath: entry.path,
            htmlOrigin,
            reviewId: review.id,
            round,
          }),
  }
}

export function VariantHtml({
  review,
  option,
  htmlOrigin,
  entry,
  cancelRef,
  saveMark,
}: {
  review: VariantsReview
  option: Option & { bundle: HtmlBundle }
  htmlOrigin?: string
  entry?: VariantHtmlEntry
  cancelRef: RefObject<VariantMarkControls | null>
  saveMark: (draft: HtmlMarkInput & { optionId: string }) => Promise<boolean>
}) {
  const widths = mergedWidths(option.bundle.widths)
  const marks = useHtmlMarks(widths)
  const { attachFrame, changeDrawing, reportDraft, reportStatus } = marks
  const toggleRef = useRef<HTMLButtonElement>(null)
  const canDraw = review.status === "waiting-user"
  const picking = canDraw && marks.picking
  const resolved = resolveVariantHtmlUrl({ review, htmlOrigin, entry })
  const src = resolved?.src
  const pane: HtmlPane = { id: "a", label: option.label, bundle: option.bundle }
  const optionMarkers = markersOfOption(review, option.id)
  const status = marks.statuses.a
  const rows =
    resolved && status
      ? marksOnPage(optionMarkers, resolved.entry.path, status.page).map((marker) => ({
          pane,
          marker,
          status: status.viewport,
        }))
      : []

  useReportDraft(marks.draft ? "draft" : null)

  const cancel = () => { cancelHtmlDrawing(changeDrawing, toggleRef) }

  useEffect(() => {
    cancelRef.current = {
      cancel() {
        if (!picking && marks.draft === undefined) return false
        cancel()
        return true
      },
      isMarking: () => picking || marks.draft !== undefined,
    }
    return () => {
      cancelRef.current = null
    }
  })

  const frameRef = useCallback(
    (handle: HtmlFrameHandle | null) => {
      attachFrame("a", handle)
    },
    [attachFrame]
  )

  const frameMarks: HtmlFrameMarks | undefined = resolved
    ? {
        entryPath: resolved.entry.path,
        reviewId: review.id,
        round: resolved.round,
        bundle: option.bundle,
        markers: optionMarkers,
        selectedId: marks.selectedId,
        draft: marks.draft?.mark,
        capturing: marks.capture.pending,
        visible: marks.visible,
        picking,
        onStatus: (next) => {
          reportStatus("a", next)
        },
        onDraft: (draft, page) => reportDraft("a", page, draft),
        onCancel: cancel,
      }
    : undefined

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <HtmlMarkToolbar marks={marks} hasDocument={src !== undefined} canDraw={canDraw} picking={picking} toggleRef={toggleRef}
        onDrawingChange={(pressed) => { changeDrawing(pressed, pane.id) }}>
        <OpenInTabButton src={src} label={option.label} />
      </HtmlMarkToolbar>
      <HtmlFrame
        ref={frameRef}
        src={src}
        title={option.label}
        width={marks.width}
        marks={frameMarks}
      />
      {marks.draft && (
        <HtmlMarkForm capture={marks.capture} label={option.label} width={marks.draft.mark.width}
          onSave={() => {
            if (canDraw && marks.draft) void marks.capture.save(marks.draft,
              (draft) => saveMark({ ...draft, optionId: option.id }), cancel)
          }}
          onCancel={cancel} />
      )}
      <HtmlMarkList
        rows={rows}
        paired={false}
        selectedId={marks.selectedId}
        selectionDisabled={marks.selectionDisabled}
        pictureDisabled={marks.capture.pending}
        onSelect={marks.select}
        editReviewId={canDraw ? review.id : undefined}
      />
    </div>
  )
}
