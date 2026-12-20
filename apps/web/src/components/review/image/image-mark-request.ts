import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { Schema } from "effect"
import { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { refusalError } from "@/components/review/refusal-error"

const decodeMarker = Schema.decodeUnknownSync(Marker)

export async function saveImageMark(
  reviewId: string,
  request: SaveMarkRequest
): Promise<Marker> {
  const response = await fetch(
    reviewsRoutes.saveMark.replace(":reviewId", encodeURIComponent(reviewId)),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    }
  )
  if (!response.ok) throw await refusalError("mark", response)
  const body: unknown = await response.json()
  return decodeMarker(body)
}
