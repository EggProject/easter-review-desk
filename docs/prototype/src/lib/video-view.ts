import type { Marker, VideoReview } from "./types"

export type TimedMarker = Marker & { time: number }

export function formatTime(seconds: number): string {
  const tenths = Math.floor(seconds * 10)
  const minutes = Math.floor(tenths / 600)
  const wholeSeconds = String(Math.floor(tenths / 10) % 60).padStart(2, "0")
  return `${minutes}:${wholeSeconds},${tenths % 10}`
}

export function stepTime(
  current: number,
  direction: 1 | -1,
  duration: number
): number {
  return Math.min(duration, Math.max(0, current + direction / 30))
}

export function timeMarkers(review: VideoReview): TimedMarker[] {
  return review.markers
    .filter((marker): marker is TimedMarker => marker.time !== undefined)
    .sort((a, b) => a.time - b.time)
}

export function nearestTimeMarker(
  markers: TimedMarker[],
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
export function framesAt(markers: TimedMarker[], time: number): TimedMarker[] {
  return markers.filter(
    (marker) =>
      marker.w > 0 && marker.h > 0 && Math.abs(marker.time - time) < 0.05
  )
}
