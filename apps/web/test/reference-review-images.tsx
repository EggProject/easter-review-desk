import { imageComparison } from "@easter-review-desk/test-fixtures/browser/review-images-samples"
import { ReviewScreen } from "../src/screens/review"
import { ReferenceProviders } from "./reference-review.tsx"

export function ReferenceImages() {
  return (
    <ReferenceProviders review={imageComparison}>
      <ReviewScreen reviewId={imageComparison.id} />
    </ReferenceProviders>
  )
}
