import { Schema } from "effect"
import { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type {
  EditMarkRequest,
  SaveMarkRequest,
} from "@easter-review-desk-mcp/contract/http/reviews/requests"

const decodeMarker = Schema.decodeUnknownSync(Marker)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function messageFromBody(text: string, fallback: string): string {
  const trimmed = text.trim()
  if (trimmed === "") return fallback
  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (isRecord(parsed)) {
      const message = parsed["message"]
      if (typeof message === "string" && message.trim() !== "") return message
      const reason = parsed["reason"]
      if (typeof reason === "string" && reason.trim() !== "") return reason
    }
  } catch {
    return trimmed
  }
  return trimmed
}

async function requestMarker(
  path: string,
  init: RequestInit
): Promise<Marker> {
  const response = await fetch(path, init)
  if (!response.ok) {
    const text = await response.text()
    const fallback = response.statusText.trim()
    throw new Error(
      messageFromBody(
        text,
        fallback === "" ? `HTTP ${String(response.status)}` : fallback
      )
    )
  }
  const body: unknown = await response.json()
  return decodeMarker(body)
}

function markerPath(reviewId: string, markerId: string): string {
  return `/api/reviews/${encodeURIComponent(reviewId)}/markers/${encodeURIComponent(markerId)}`
}

export async function saveVariantMark(
  reviewId: string,
  request: SaveMarkRequest
): Promise<Marker> {
  return requestMarker(`/api/reviews/${encodeURIComponent(reviewId)}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  })
}

export async function editVariantMark(
  reviewId: string,
  markerId: string,
  change: EditMarkRequest
): Promise<Marker> {
  return requestMarker(markerPath(reviewId, markerId), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  })
}

export async function deleteVariantMark(
  reviewId: string,
  markerId: string
): Promise<Marker> {
  return requestMarker(markerPath(reviewId, markerId), {
    method: "DELETE",
    headers: { "content-type": "application/json" },
  })
}
