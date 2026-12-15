import { Schema } from "effect"
import { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type {
  EditMarkRequest,
  SaveMarkRequest,
} from "@easter-review-desk-mcp/contract/http/reviews/requests"
import {
  refusalError,
  type RefusalSubject,
} from "@/components/review/refusal-error"

const decodeMarker = Schema.decodeUnknownSync(Marker)

async function requestMarker(
  path: string,
  init: RequestInit,
  subject: RefusalSubject
): Promise<Marker> {
  const response = await fetch(path, init)
  if (!response.ok) throw await refusalError(subject, response)
  const body: unknown = await response.json()
  return decodeMarker(body)
}

function markerPath(reviewId: string, markerId: string): string {
  return `/api/reviews/${encodeURIComponent(reviewId)}/markers/${encodeURIComponent(markerId)}`
}

export async function saveReviewMark(
  reviewId: string,
  request: SaveMarkRequest
): Promise<Marker> {
  return requestMarker(
    `/api/reviews/${encodeURIComponent(reviewId)}/markers`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    },
    "mark"
  )
}

export async function editReviewMark(
  reviewId: string,
  markerId: string,
  change: EditMarkRequest
): Promise<Marker> {
  return requestMarker(
    markerPath(reviewId, markerId),
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(change),
    },
    "mark"
  )
}

export async function deleteReviewMark(
  reviewId: string,
  markerId: string
): Promise<Marker> {
  return requestMarker(
    markerPath(reviewId, markerId),
    {
      method: "DELETE",
      headers: { "content-type": "application/json" },
    },
    "mark-delete"
  )
}
