import { batchComparison } from "@easter-review-desk/test-fixtures/browser/review-batches-samples"
import { BatchScreen } from "../src/screens/batch"
import { ReferenceProviders } from "./reference-review.tsx"

export function ReferenceBatches() {
  return (
    <ReferenceProviders review={batchComparison}>
      <BatchScreen review={batchComparison} />
    </ReferenceProviders>
  )
}
