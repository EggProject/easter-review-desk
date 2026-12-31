import { isRecord } from "@easter-review-desk/browser-harness/guards"

interface ServeLine {
  readonly url: string
  readonly reviews: Readonly<Record<string, string>>
}

export function isDecisionLine(value: unknown): value is ServeLine {
  if (!isRecord(value)) return false
  const url = value["url"]
  const listed = value["reviews"]
  return (
    typeof url === "string" &&
    isRecord(listed) &&
    Object.values(listed).every((id) => typeof id === "string")
  )
}
