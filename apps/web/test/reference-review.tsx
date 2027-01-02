import type { Review } from "@easter-review-desk/domain-schemas/review"
import type { ReactNode } from "react"
import { createPortal } from "react-dom"
import { useLowerPanel } from "@easter-review-desk/review-state/components/review/review-lower-panel"
import {
  AppProviders,
  deskStateFromSnapshot,
  useDesk,
  type DeskState,
  type Screen
} from "@easter-review-desk/review-state/review-state"
import {
  reviewExampleImage,
  reviewExampleIssueTitle,
  reviewExampleQueue,
  reviewExampleNow,
  reviewExampleReview,
  reviewExampleSnapshot,
  reviewExampleViewerClass,
  reviewExampleViewerImageClass
} from "@easter-review-desk/test-fixtures/browser/review-decisions"
import { LeaveDialog } from "../src/components/review/leave-guard"
import { ReviewFrame } from "../src/components/review/review-frame"
import { ReviewSidePanel } from "../src/components/review/review-side-panel"
import { TooltipProvider } from "../src/components/ui/tooltip"

const referenceScreen: Screen = {
  name: "review",
  reviewId: reviewExampleReview.id
}

const paired = new URLSearchParams(location.search).get("queue") === "pair"

const referenceInitialState: DeskState = deskStateFromSnapshot(
  paired ? { ...reviewExampleSnapshot, reviews: [...reviewExampleQueue] } : reviewExampleSnapshot,
  referenceScreen,
  reviewExampleNow
)

const referenceInitialScreen = () => referenceScreen

const referenceFeedback = {
  reportError: () => undefined,
  decisionFailed: () => undefined,
  decisionSaved: () => undefined
}

function LowerPanelSample() {
  const panel = useLowerPanel()
  const label = <span data-example="lower-panel">{reviewExampleIssueTitle}</span>
  if (panel === undefined) return label
  return panel === null ? null : createPortal(label, panel)
}

function ReferenceReviewContent() {
  const { state } = useDesk()
  // The single comparison keeps the submitted item on screen to inspect its summary.
  const reviewId = paired && state.screen.name === "review" ? state.screen.reviewId : reviewExampleReview.id
  const review = state.reviews.find((entry) => entry.id === reviewId) ?? reviewExampleReview
  return (
    <ReviewFrame
      key={review.id}
      review={review}
      lowerPanel={paired}
      panel={<ReviewSidePanel review={review} />}
    >
      <div className={reviewExampleViewerClass} data-example="review-content">
        <img
          className={reviewExampleViewerImageClass}
          src={reviewExampleImage}
          alt=""
          width={640}
          height={360}
        />
        {paired && <LowerPanelSample />}
      </div>
    </ReviewFrame>
  )
}

export function ReferenceProviders({ children, review }: { children: ReactNode; review?: Review }) {
  const initialState = review === undefined
    ? referenceInitialState
    : deskStateFromSnapshot({ ...reviewExampleSnapshot, reviews: [review] }, referenceScreen, reviewExampleNow)
  return (
    <AppProviders
      dialog={LeaveDialog}
      feedback={referenceFeedback}
      initialState={initialState}
      initialScreen={referenceInitialScreen}
    >
      <TooltipProvider>{children}</TooltipProvider>
    </AppProviders>
  )
}

export function ReferenceReview() {
  return (
    <ReferenceProviders>
      <ReferenceReviewContent />
    </ReferenceProviders>
  )
}
