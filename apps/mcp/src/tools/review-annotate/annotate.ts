import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import type { ReviewAnnotateInput } from "@easter-review-desk-mcp/contract/mcp/review-annotate"
import { ReviewAnnotateResult } from "@easter-review-desk-mcp/contract/mcp/review-annotate"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/wire-values"
import type { AnnotationRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import type { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Array, Schema } from "effect"
import { ReviewTarget, annotationMark } from "./mark-request.ts"
import { failure, type ReviewChangeRequest } from "./server.ts"

const decodeTarget = Schema.decodeUnknownSync(ReviewTarget)
const decodeResult = Schema.decodeUnknownSync(ReviewAnnotateResult, mcpParseOptions)

const refusals = {
  kind: "a jelölés nem illik a tételhez",
  note: "a jelölés jegyzete nem lehet üres",
  status: "a tétel már nem várakozik",
  author: "ez a jelölés nem írható át",
  option: "ismeretlen javaslat",
  reason: "üres indok",
  unreviewed: "a tétel még nincs átnézve",
  round: "a tétel közben új kört kapott",
  number: "a jelölés száma már foglalt",
} as const satisfies Record<Refused["reason"], string>

async function requireOk(response: Response, reviewId: string, route: string) {
  if (response.status === 404) throw new Error(`${reviewId}: ismeretlen tétel.`)
  if (!response.ok) throw await failure(response, `${reviewId} ${route}`, refusals)
}

export async function annotateReview(request: ReviewChangeRequest, input: ReviewAnnotateInput) {
  const id = input.review_id
  const base = reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(id))
  const snapshotResponse = await request(base, { method: "GET" })
  await requireOk(snapshotResponse, id, "snapshot")
  const snapshot = decodeTarget(await snapshotResponse.json())
  const annotation: AnnotationRequest = {
    round: Array.lastNonEmpty(snapshot.rounds).n,
    marks: (input.markers ?? []).map((marker) => annotationMark(snapshot, marker)),
    ...(input.comment === undefined ? {} : { comment: input.comment }),
  }
  const response = await request(reviewsRoutes.saveAnnotation.replace(":reviewId", encodeURIComponent(id)), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(annotation),
  })
  await requireOk(response, id, "jelölés vagy megjegyzés")
  const content = []
  if (annotation.marks.length > 0) content.push({ type: "text" as const, text: "Jelölés mentve." })
  if (input.comment !== undefined) content.push({ type: "text" as const, text: "Megjegyzés mentve." })
  return decodeResult({ content })
}
