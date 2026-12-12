import { useCallback } from "react"
import { cn } from "cn"
import { useMinWidth } from "@/hooks/use-min-width"
import type { HtmlReview, VariantsReview } from "@/lib/types"
import { HtmlBadge } from "./html-badge"
import { HtmlFrame, type HtmlFrameHandle } from "./html-frame"
import { HtmlMarkForm } from "./html-mark-form"
import { HtmlMarkList } from "./html-mark-list"
import { HtmlMarkToolbar } from "./html-mark-toolbar"
import { OpenInTabButton } from "./open-in-tab"
import { useHtmlMarks, type HtmlMarkPane } from "./use-html-marks"

function PaneHeader({ pane }: { pane: HtmlMarkPane }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2>{pane.label}</h2>
      <HtmlBadge bundle={pane.bundle} />
      <OpenInTabButton bundle={pane.bundle} label={pane.label} />
    </div>
  )
}

function MarkingPane({
  pane,
  marks,
  standalone,
}: {
  pane: HtmlMarkPane
  marks: ReturnType<typeof useHtmlMarks>
  standalone: boolean
}) {
  const { attachFrame } = marks
  const { id } = pane
  const ref = useCallback(
    (frame: HtmlFrameHandle | null) => attachFrame(id, frame),
    [attachFrame, id]
  )
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {standalone && <PaneHeader pane={pane} />}
      <HtmlFrame {...marks.frameProps(pane)} ref={ref} />
    </div>
  )
}

export function HtmlMarkingViewer({
  review,
  panes,
}: {
  review: HtmlReview | VariantsReview
  panes: HtmlMarkPane[]
}) {
  const marks = useHtmlMarks(review, panes)
  const wide = useMinWidth(900)
  const standalone = review.kind === "html"
  const firstPane = panes[0]
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        standalone ? "gap-4 p-4" : "gap-3"
      )}
    >
      <HtmlMarkToolbar marks={marks} toggleRef={marks.draft.attachToggle}>
        {!standalone && firstPane && (
          <OpenInTabButton bundle={firstPane.bundle} label={firstPane.label} />
        )}
      </HtmlMarkToolbar>
      <div
        className={cn(
          "grid gap-4",
          wide && panes.length === 2 && "grid-cols-2"
        )}
      >
        {panes.map((pane) => (
          <MarkingPane
            key={pane.id}
            pane={pane}
            marks={marks}
            standalone={standalone}
          />
        ))}
      </div>
      <HtmlMarkForm marking={marks.draft} onSave={marks.save} />
      {standalone && (
        <p className="text-sm text-muted-foreground">
          A beágyazott oldal kattintható. Amit benne csinálsz, az nem mentődik.
        </p>
      )}
      <HtmlMarkList panes={panes} marks={marks} />
    </div>
  )
}
