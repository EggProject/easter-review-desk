import { useCallback, useEffect, useRef, type RefObject } from "react"
import { flushSync } from "react-dom"
import { useReportDraft } from "@/components/review/leave-guard"
import type { VariantMarkControls } from "@/components/review/variants/variant-dialog"
import { markersOfOption } from "@/components/review/variants/variant-marks"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import { Toggle } from "@/components/ui/toggle"
import { marksOnPage } from "@/lib/html-marks"
import type { HtmlBundle, HtmlPane } from "@easter-review-desk-mcp/contract/domain/media"
import type { Option } from "@easter-review-desk-mcp/contract/domain/review"
import { HtmlFrame, resolveHtmlEntryUrl, type HtmlFrameHandle } from "./html-frame"
import { HtmlMarkList } from "./html-mark-list"
import { HtmlMarkForm } from "./html-mark-form"
import type { HtmlMarkInput } from "./use-html-mark-draft"
import { HtmlWidthToggle } from "./html-width-toggle"
import { OpenInTabButton } from "./open-in-tab"
import type { HtmlFrameMarks } from "./use-html-frame"
import { mergedWidths, useHtmlMarks } from "./use-html-marks"

export interface VariantHtmlEntry {
  readonly path: string
  readonly url: string
}

export type VariantHtmlEntries = Readonly<Partial<Record<string, VariantHtmlEntry>>>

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

  function cancel() {
    flushSync(() => { changeDrawing(false) })
    toggleRef.current?.focus()
  }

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
      <div className="flex flex-wrap items-center gap-3">
        <HtmlWidthToggle
          widths={widths}
          width={marks.width}
          onChange={marks.changeWidth}
          disabled={marks.draft !== undefined}
        />
        <Toggle
          ref={toggleRef}
          variant="outline"
          pressed={picking}
          disabled={!canDraw}
          onPressedChange={(pressed) => { changeDrawing(pressed, pane.id) }}
        >
          Jelölés rajzolása
        </Toggle>
        <OpenInTabButton src={src} label={option.label} />
      </div>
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
        onSelect={marks.select}
      />
    </div>
  )
}
