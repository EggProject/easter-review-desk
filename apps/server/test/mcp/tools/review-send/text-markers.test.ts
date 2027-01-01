import type { ReviewSendInput } from "@easter-review-desk/mcp-contract/review-send"
import { expect, it } from "@effect/vitest"
import { uploadMarkers } from "@easter-review-desk/hyper-transport/mcp/tools/review-send/markers"

const review = {
  kind: "text",
  title: "Repeated label",
  question: "Keep both labels?",
  before: { label: "Before", text: "Save once." },
  after: { label: "After", text: "Use Save here and Save there." },
  markers: [{ n: 1, note: "Check the label.", passage: { side: "after", quote: "Save" } }],
} satisfies ReviewSendInput

it("marks the first occurrence on the selected side", () => {
  expect(uploadMarkers(review)).toMatchObject([
    { passage: { side: "after", quote: "Save", start: 4, end: 8 } },
  ])
})

it("rejects a quotation found only on the other side", () => {
  expect(() => uploadMarkers({ ...review, after: { ...review.after, text: "Use this label." } }))
    .toThrow("The marked quotation is absent from the after text: Save")
})
