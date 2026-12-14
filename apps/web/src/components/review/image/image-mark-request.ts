import { Predicate, Schema } from "effect"
import { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"

const decodeMarker = Schema.decodeUnknownSync(Marker)

async function readErrorMessage(response: Response): Promise<string> {
  const text = (await response.text()).trim()
  if (text) {
    try {
      const parsed: unknown = JSON.parse(text)
      if (Predicate.isObject(parsed)) {
        const message = parsed.message ?? parsed.error ?? parsed.reason
        if (Predicate.isString(message) && message.trim()) return message
      }
    } catch {
      return text
    }
    return text
  }
  return `The mark was refused: ${String(response.status)}`
}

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
  if (!response.ok) throw new Error(await readErrorMessage(response))
  const body: unknown = await response.json()
  return decodeMarker(body)
}
