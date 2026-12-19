import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { Review } from "./types"

export const FALLBACK_FRAME_DURATION = 1 / 30

export type VideoReview = Extract<Review, { kind: "video" }>

export type TimedMarker = Marker & { time: number }

/** Whether a frame was drawn for the mark. A video mark may stand for a moment only. */
export function hasFrame(marker: Pick<Marker, "w" | "h">): boolean {
  return marker.w > 0 && marker.h > 0
}

export function formatTime(seconds: number): string {
  const clamped = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  const tenths = Math.floor(clamped * 10)
  const minutes = Math.floor(tenths / 600)
  const wholeSeconds = String(Math.floor(tenths / 10) % 60).padStart(2, "0")
  return `${String(minutes)}:${wholeSeconds},${String(tenths % 10)}`
}

export function stepTime(
  current: number,
  direction: 1 | -1,
  duration: number
): number {
  const safeDuration =
    Number.isFinite(duration) && duration > 0 ? duration : 0
  const safeCurrent = Number.isFinite(current) ? current : 0
  return Math.min(safeDuration, Math.max(0, safeCurrent + direction / 30))
}

export function timeMarkers(
  review: Pick<VideoReview, "markers">
): TimedMarker[] {
  return review.markers
    .filter((marker): marker is TimedMarker => marker.time !== undefined)
    .sort((a, b) => a.time - b.time)
}

export function nearestTimeMarker(
  markers: readonly TimedMarker[],
  time: number
): TimedMarker | undefined {
  let nearest: TimedMarker | undefined
  let distance = 0.25
  for (const marker of markers) {
    const gap = Math.abs(marker.time - time)
    if (gap > distance) continue
    if (gap === distance && nearest && nearest.n <= marker.n) continue
    nearest = marker
    distance = gap
  }
  return nearest
}

/** The marks whose frame shows over the picture at this moment: the ones made at it. */
export function framesAt(
  markers: readonly TimedMarker[],
  time: number
): TimedMarker[] {
  return markers.filter(
    (marker) => hasFrame(marker) && Math.abs(marker.time - time) < 0.05
  )
}
