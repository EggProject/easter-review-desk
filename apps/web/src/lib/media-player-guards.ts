import { Predicate } from "effect"

export const isRecord = Predicate.isObject

export function isFraction(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 1
}

export function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
}

export function hasAutoResolutionSource(media: unknown): media is { source: Record<string, unknown> | null } {
  return isRecord(media) && Predicate.isObjectOrArray(media.videoRenditions) &&
    (media.source === null || isRecord(media.source))
}
