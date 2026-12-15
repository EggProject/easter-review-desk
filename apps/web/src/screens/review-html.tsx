import { useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { cn } from "cn"
import { HtmlBadge } from "@/components/review/html/html-badge"
import { HtmlFrame, resolveHtmlEntryUrl } from "@/components/review/html/html-frame"
import { HtmlWidthToggle } from "@/components/review/html/html-width-toggle"
import { OpenInTabButton } from "@/components/review/html/open-in-tab"
import { ReviewFrame } from "@/components/review/review-frame"
import { useLowerPanel } from "@/components/review/review-lower-panel"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useMinWidth } from "@/hooks/use-min-width"
import type { Review } from "@/lib/types"
import type { HtmlPane } from "@easter-review-desk-mcp/contract/domain/media"

export type HtmlReview = Extract<Review, { kind: "html" }>
export type HtmlPaneEntries = Readonly<Partial<Record<HtmlPane["id"], {
  readonly path: string
  readonly url: string
}>>>

function mergedWidths(panes: readonly HtmlPane[]): number[] {
  return [...new Set(panes.flatMap(({ bundle }) => bundle.widths))]
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b)
}

function HtmlPaneView({
  pane,
  width,
  src,
}: {
  pane: HtmlPane
  width: number | "fit"
  src: string | undefined
}) {
  return (
    <div
      key={pane.id}
      data-html-pane={pane.id}
      className="flex min-w-0 flex-col gap-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2>{pane.label}</h2>
        <HtmlBadge bundle={pane.bundle} />
        <OpenInTabButton src={src} label={pane.label} />
      </div>
      <HtmlFrame src={src} title={pane.label} width={width} />
    </div>
  )
}

function HtmlViewer({
  review,
  htmlOrigin,
  entries,
  lowerContent,
}: {
  review: HtmlReview
  htmlOrigin: string
  entries: HtmlPaneEntries
  lowerContent?: ReactNode
}) {
  const [width, setWidth] = useState<number | "fit">("fit")
  const [stacked, setStacked] = useState(false)
  const wide = useMinWidth(900)
  const lowerPanel = useLowerPanel()
  const widths = mergedWidths(review.panes)
  const isSideBySide = wide && review.panes.length === 2 && !stacked
  const latestRound = review.rounds.at(-1)?.n

  return (
    <div
      data-testid="html-viewer"
      className="flex min-w-0 flex-col gap-4 p-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <HtmlWidthToggle widths={widths} width={width} onChange={setWidth} />
        {wide && review.panes.length === 2 && (
          <ToggleGroup
            aria-label="A két oldal elrendezése"
            value={[stacked ? "stack" : "side"]}
            onValueChange={(values) => {
              if (values[0]) setStacked(values[0] === "stack")
            }}
            variant="outline"
          >
            <ToggleGroupItem value="side">Egymás mellett</ToggleGroupItem>
            <ToggleGroupItem value="stack">Egymás alatt</ToggleGroupItem>
          </ToggleGroup>
        )}
      </div>
      <div
        data-testid="html-panes"
        data-layout={isSideBySide ? "side" : "stack"}
        className={cn("grid gap-4", isSideBySide && "grid-cols-2")}
      >
        {review.panes.map((pane) => {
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
          return <HtmlPaneView key={pane.id} pane={pane} width={width} src={src} />
        })}
      </div>
      <p className="text-sm text-muted-foreground">
        A beágyazott oldal kattintható. Amit benne csinálsz, az nem mentődik.
      </p>
      {lowerContent !== undefined &&
        (lowerPanel === undefined ? (
          <div data-testid="html-lower-slot">{lowerContent}</div>
        ) : (
          lowerPanel &&
          createPortal(
            <div data-testid="html-lower-slot">{lowerContent}</div>,
            lowerPanel
          )
        ))}
    </div>
  )
}

export function ReviewHtmlScreen({
  review,
  htmlOrigin,
  entries,
  panel,
  lowerContent,
}: {
  review: HtmlReview
  htmlOrigin: string
  entries: HtmlPaneEntries
  panel?: ReactNode
  lowerContent?: ReactNode
}) {
  return (
    <ReviewFrame
      review={review}
      lowerPanel
      panel={panel ?? <ReviewSidePanel review={review} />}
    >
      <HtmlViewer
        key={review.id}
        review={review}
        htmlOrigin={htmlOrigin}
        entries={entries}
        lowerContent={lowerContent}
      />
    </ReviewFrame>
  )
}
