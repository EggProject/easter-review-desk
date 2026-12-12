import { useState } from "react"
import { cn } from "cn"
import { HtmlBadge } from "@/components/review/html/html-badge"
import { HtmlFrame } from "@/components/review/html/html-frame"
import { HtmlWidthToggle } from "@/components/review/html/html-width-toggle"
import { OpenInTabButton } from "@/components/review/html/open-in-tab"
import { ReviewFrame } from "@/components/review/review-frame"
import { useMinWidth } from "@/hooks/use-min-width"
import { markersOfPane } from "@/lib/mark-view"
import type { HtmlReview } from "@/lib/types"

export function ReviewHtmlScreen({ review }: { review: HtmlReview }) {
  const [width, setWidth] = useState<number | "fit">("fit")
  const wide = useMinWidth(900)
  return (
    <ReviewFrame review={review}>
      <div className="flex min-w-0 flex-col gap-4 p-4">
        <HtmlWidthToggle
          widths={[
            ...new Set(review.panes.flatMap((pane) => pane.bundle.widths)),
          ].sort((a, b) => a - b)}
          width={width}
          onChange={setWidth}
        />
        <div
          className={cn(
            "grid gap-4",
            wide && review.panes.length === 2 && "grid-cols-2"
          )}
        >
          {review.panes.map((pane) => (
            <section key={pane.id} className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2>{pane.label}</h2>
                <HtmlBadge bundle={pane.bundle} />
                <OpenInTabButton bundle={pane.bundle} label={pane.label} />
              </div>
              <HtmlFrame
                bundle={pane.bundle}
                marks={markersOfPane(review, pane.id)}
                title={pane.label}
                width={width}
              />
            </section>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          A beágyazott oldal kattintható. Amit benne csinálsz, az nem mentődik.
        </p>
      </div>
    </ReviewFrame>
  )
}
