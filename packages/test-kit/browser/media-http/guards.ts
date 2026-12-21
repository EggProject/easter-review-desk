interface ServeLine {
  readonly url: string
  readonly png: string
  readonly video: string
}

export function isMediaLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  const field = (name: string): unknown => entries.find(([key]) => key === name)?.[1]
  return typeof field("url") === "string" && typeof field("png") === "string" && typeof field("video") === "string"
}
