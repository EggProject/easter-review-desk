import { Predicate } from "effect"

interface ServeLine {
  readonly url: string
  readonly htmlOrigin: string
  readonly reviewIds: Readonly<Record<string, string>>
}

export function isViewerLine(value: unknown): value is ServeLine {
  if (!Predicate.isObject(value)) return false
  if (typeof value.url !== "string" || typeof value.htmlOrigin !== "string") {
    return false
  }
  if (!Predicate.isObject(value.reviewIds)) return false
  return Object.values(value.reviewIds).every((entry) => typeof entry === "string")
}

export function isHtmlServiceLine(value: unknown): value is { desk: string; entry: string } {
  return (
    Predicate.isObject(value) &&
    typeof value.desk === "string" &&
    typeof value.entry === "string"
  )
}


interface RawSnapshot {
  reviews: Record<string, unknown>[]
  [key: string]: unknown
}

export function isRawSnapshot(value: unknown): value is RawSnapshot {
  return (
    Predicate.isObject(value) &&
    "reviews" in value &&
    Array.isArray(value.reviews) &&
    value.reviews.every(Predicate.isObject)
  )
}
