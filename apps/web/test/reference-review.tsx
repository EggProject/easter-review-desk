import type { ReactNode } from "react"
import {
  AppProviders,
  deskStateFromSnapshot,
  useDesk,
  type DeskState,
  type Screen
} from "@easter-review-desk/review-state/review-state"
import {
  reviewExampleImage,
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

const referenceInitialState: DeskState = deskStateFromSnapshot(
  reviewExampleSnapshot,
  referenceScreen,
  reviewExampleNow
)

const referenceInitialScreen = () => referenceScreen

const referenceFeedback = {
  reportError: () => undefined,
  decisionFailed: () => undefined,
  decisionSaved: () => undefined
}

function ReferenceReviewContent() {
  const { state } = useDesk()
  const review =
    state.reviews.find((entry) => entry.id === reviewExampleReview.id) ??
    reviewExampleReview
  return (
    <ReviewFrame
      review={review}
      panel={<ReviewSidePanel review={review} />}
    >
      <div className={reviewExampleViewerClass}>
        <img
          className={reviewExampleViewerImageClass}
          src={reviewExampleImage}
          alt=""
          width={640}
          height={360}
        />
      </div>
    </ReviewFrame>
  )
}

export function ReferenceProviders({ children }: { children: ReactNode }) {
  return (
    <AppProviders
      dialog={LeaveDialog}
      feedback={referenceFeedback}
      initialState={referenceInitialState}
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
