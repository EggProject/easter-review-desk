import type { UploadMeta } from "@easter-review-desk/contract/http/reviews/requests"
import type { ReviewSendInput } from "@easter-review-desk/contract/mcp/review-send"

export function uploadMarkers(input: ReviewSendInput): UploadMeta["markers"] {
  return input.markers?.map(({ n, ...mark }) => {
    const region = { n, x: 0, y: 0, w: 0, h: 0, author: "agent" as const }
    // A selector without an area marks the whole element, as in review_annotate.
    if ("anchor" in mark) return { ...region, w: 1, h: 1, ...mark, anchor: { ...mark.anchor, text: "" } }
    if ("passage" in mark && input.kind === "text") {
      const { side, quote } = mark.passage
      const start = input[side].text.indexOf(quote)
      if (start < 0) throw new Error(`The marked quotation is absent from the ${side} text: ${quote}`)
      return { ...region, ...mark, passage: { side, quote, start, end: start + quote.length } }
    }
    if ("passage" in mark) throw new Error("A text mark requires a text review.")
    return { ...region, ...mark }
  })
}
