import { Schema } from "effect"
import { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"

const decodeMarker = Schema.decodeUnknownSync(Marker)

export async function saveImageMark(
  reviewId: string,
  request: SaveMarkRequest
): Promise<Marker> {
  const response = await fetch(
    `/api/reviews/${encodeURIComponent(reviewId)}/markers`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    }
  )
  if (!response.ok)
    throw new Error(`The mark was refused: ${String(response.status)}`)
  const body: unknown = await response.json()
  return decodeMarker(body)
}
