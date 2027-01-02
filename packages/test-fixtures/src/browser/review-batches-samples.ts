import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import { comparisonDetails, comparisonShot } from "./review-images-samples.ts"

export const batchComparison: BatchReview = {
  ...comparisonDetails,
  kind: "batch",
  title: "Checkout steps",
  frames: [
    { id: "checkout", page: "Checkout", shot: comparisonShot("checkout", 640) },
    { id: "cart", page: "Cart", shot: comparisonShot("cart", 640), verdict: "ok" },
    { id: "address", page: "Address", shot: comparisonShot("address", 960), verdict: "change", note: "Tighten spacing" },
    { id: "confirmation", page: "Confirmation", shot: comparisonShot("confirmation", 960, true) },
  ],
  markers: [{
    id: "address-note", n: 1, author: "user", frameId: "address",
    x: 0.2, y: 0.21, w: 0.35, h: 0.07, note: "Tighten spacing",
  }],
}
