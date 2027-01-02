import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { Review } from "@easter-review-desk/domain-schemas/review"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import {
  ReviewFrameLayout, ReviewFramePopup, type ReviewFrameOptions,
} from "@easter-review-desk/ui-review-frame/review-frame"
import {
  ReviewSidePanelTab, type ReviewSidePanelOptions,
} from "@easter-review-desk/ui-review-side-panel/review-side-panel"
import { ImageViewsComparison } from "@easter-review-desk/ui-image-views/image-views"
import { Schema } from "effect"
import {
  formatReviewTab, formatReviewTemplate, reviewExampleIssueTitle, reviewExampleLabels, ReviewExampleLabels,
} from "./review-decisions.ts"

const ComparisonSettings = Schema.Struct({
  layout: ReviewFrameLayout,
  popup: ReviewFramePopup,
  initialTab: ReviewSidePanelTab,
  wideQuery: Schema.NonEmptyString,
  comparison: ImageViewsComparison,
  batchWidth: Schema.Union([Schema.Literal("all"), Schema.Number]),
})

export const Comparison = Schema.Struct({
  settings: ComparisonSettings,
  labels: ReviewExampleLabels,
  kind: Schema.NonEmptyString,
  initialWide: Schema.Boolean,
  initiallyReady: Schema.Boolean,
})
export type Comparison = typeof Comparison.Type

export async function comparison(language: Language, root: HTMLElement, kind: "batch" | "before-after"): Promise<Comparison> {
  const page = root.ownerDocument
  const response = await fetch(new URL("/review-settings.json", page.baseURI))
  if (!response.ok) throw new Error("Cannot load the review comparison settings")
  const settings = Schema.decodeUnknownSync(ComparisonSettings)(await response.json())
  const labels = await reviewExampleLabels(language)
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  return {
    settings,
    labels,
    kind: kind === "batch" ? translate("navigation.kind.batch") : translate("navigation.kind.beforeAfter"),
    initialWide: page.defaultView?.matchMedia(settings.wideQuery).matches ?? false,
    initiallyReady: page.getElementById("splash") === null,
  }
}

export function comparisonOptions(
  { settings, labels, kind }: Comparison,
  review: Review,
  wide: boolean,
  focusReady: boolean,
) {
  const statusLabel = labels.statuses[review.status]
  const frame: Omit<ReviewFrameOptions<never>, "children" | "panel" | "review" | "onEmit"> = {
    reviews: [review],
    wide,
    focusReady,
    layout: settings.layout,
    popup: settings.popup,
    labels: { ...labels.frame, kind, status: statusLabel },
    formatPosition: (index, total) => formatReviewTemplate(labels.templates.position, { index, total }, labels.language),
    formatWaiting: () => labels.waitingZero,
  }
  const sidePanel: Omit<ReviewSidePanelOptions<never>, "review" | "decisionSlot" | "onEmit"> = {
    labels: { ...labels.sidePanel, statusLabel },
    initialTab: settings.initialTab,
    comments: [],
    commentText: "",
    rounds: [],
    facts: {
      issueKey: review.issueKey,
      issueTitle: reviewExampleIssueTitle,
      page: review.page,
      sessionId: review.sessionId,
      tags: review.tags,
      received: labels.now,
    },
    popup: settings.popup,
    formatComments: total => formatReviewTab(labels.templates.comments, total, labels.language),
    formatRounds: total => formatReviewTab(labels.templates.rounds, total, labels.language),
  }
  return { frame, sidePanel }
}
