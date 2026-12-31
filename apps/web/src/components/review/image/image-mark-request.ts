import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { Schema } from "effect"
import { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { responseError } from "@easter-review-desk/review-state/lib/response-error"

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
  if (!response.ok) throw await responseError(response)
  const body: unknown = await response.json()
  return decodeMarker(body)
}
