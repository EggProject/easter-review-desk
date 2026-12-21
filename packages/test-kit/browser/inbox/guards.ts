import { Predicate } from "effect"

interface ServeLine {
  readonly url: string
}

export function isInboxLine(value: unknown): value is ServeLine {
  return Predicate.isObject(value) && typeof value.url === "string"
}
