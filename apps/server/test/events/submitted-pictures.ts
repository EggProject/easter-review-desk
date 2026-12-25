import type { SubmitRequest } from "@easter-review-desk/contract/http/submissions/requests"
import { Effect } from "effect"
import { imageBytes } from "../reviews/marks/samples.ts"

export const submittedPage = Effect.map(imageBytes, (bytes): typeof SubmitRequest.Type => ({
  pageUrl: "https://example.com/", pageTitle: "Card", sessionId: "review-session",
  marks: [{
    note: "Check the card.",
    picture: { src: `data:image/png;base64,${bytes.toString("base64")}`, width: 390, height: 50, x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
  }],
}))
