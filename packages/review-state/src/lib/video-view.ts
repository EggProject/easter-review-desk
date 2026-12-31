import type { TFunction } from "@easter-review-desk/translations/translations"
import { config } from "../config.ts"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Review } from "./types.ts"

// Estimate for unmeasured media frames, independent of the configured button step.
export const FALLBACK_FRAME_DURATION = 1 / 30

// A tolerance spanning an entire picture would exclude even its exact timestamp.
export function frameTolerance(duration: number | null): number {
  const tolerance = config.video.frameEpsilonSeconds
  return tolerance < (duration ?? FALLBACK_FRAME_DURATION) ? tolerance : 0
}

export type VideoReview = Extract<Review, { kind: "video" }>

export type TimedMarker = Marker & { time: number }

export const isTimedMarker = (marker: Marker): marker is TimedMarker => marker.time !== undefined

/** Whether a frame was drawn for the mark. A video mark may stand for a moment only. */
export function hasFrame(marker: Pick<Marker, "w" | "h">): boolean {
  return marker.w > 0 && marker.h > 0
}

export function formatTime(seconds: number, t: TFunction<"web">): string {
  const clamped = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  const { fractionDigits, secondDigits } = config.clock
  const scale = 10 ** fractionDigits
  const ticks = Math.floor(clamped * scale)
  const minutes = Math.floor(ticks / (60 * scale))
  return t("video.time", {
    ns: "web",
    minutes,
    seconds: (ticks % (60 * scale)) / scale,
    formatParams: {
      seconds: {
        minimumIntegerDigits: secondDigits,
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
      },
    },
  })
}

export function stepTime(
  current: number,
  direction: 1 | -1,
  duration: number
): number {
  const safeDuration =
    Number.isFinite(duration) && duration > 0 ? duration : 0
  const safeCurrent = Number.isFinite(current) ? current : 0
  return Math.min(safeDuration, Math.max(0, safeCurrent + direction / config.video.framesPerSecond))
}

export function timeMarkers(
  review: Pick<VideoReview, "markers">
): TimedMarker[] {
  return review.markers
    .filter(isTimedMarker)
    .sort((a, b) => a.time - b.time)
}

export function nearestTimeMarker(
  markers: readonly TimedMarker[],
  time: number
): TimedMarker | undefined {
  let nearest: TimedMarker | undefined
  let distance = config.video.nearestSeconds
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
    (marker) => hasFrame(marker) && Math.abs(marker.time - time) < config.video.overlaySeconds
  )
}
