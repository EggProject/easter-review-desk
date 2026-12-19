import { useCallback, useEffect, useState, type RefObject } from "react"
import { createPortal } from "react-dom"
import { cn } from "cn"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { useWideLayout } from "@/hooks/use-min-width"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { HtmlReview, VariantsReview } from "@/lib/types"
import { useLowerPanel } from "../review-lower-panel"
import type { VariantMarkControls } from "../variants/variant-dialog"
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

function useCancelMark(
  standalone: boolean,
  draft: ReturnType<typeof useHtmlMarks>["draft"],
  cancelRef?: RefObject<VariantMarkControls | null>
) {
  const marking = draft.drawing || draft.pending
  useScreenKeys(
    standalone && marking
      ? {
          Escape: draft.cancel,
        }
      : {}
  )
  useEffect(() => {
    if (!cancelRef) return
    cancelRef.current = {
      cancel() {
        if (!marking) return false
        draft.cancel()
        return true
      },
      isMarking: () => marking,
    }
    return () => {
      cancelRef.current = null
    }
  })
}

export function HtmlMarkingViewer({
  review,
  panes,
  cancelRef,
}: {
  review: HtmlReview | VariantsReview
  panes: HtmlMarkPane[]
  cancelRef?: RefObject<VariantMarkControls | null>
}) {
  const marks = useHtmlMarks(review, panes)
  const wide = useWideLayout()
  const standalone = review.kind === "html"
  const firstPane = panes[0]
  const lowerPanel = useLowerPanel()
  const [stacked, setStacked] = useState(false)
  const list = (
    <HtmlMarkList
      panes={panes}
      marks={marks}
      editReviewId={review.status === "waiting-user" ? review.id : undefined}
    />
  )
  useCancelMark(standalone, marks.draft, cancelRef)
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
        {wide && panes.length === 2 && (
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
      </HtmlMarkToolbar>
      <div
        className={cn(
          "grid gap-4",
          wide && panes.length === 2 && !stacked && "grid-cols-2"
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
      {lowerPanel === undefined
        ? list
        : lowerPanel && createPortal(list, lowerPanel)}
    </div>
  )
}
