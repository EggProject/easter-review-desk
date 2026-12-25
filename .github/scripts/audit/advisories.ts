import { ci } from "../config.ts"
import { isRecord } from "./guards.ts"

export interface Advisory {
  readonly severity: string
  readonly title: string
  readonly url: string
}

export function isAdvisory(value: unknown): value is Advisory {
  return isRecord(value) && typeof value.severity === "string" && typeof value.title === "string" && typeof value.url === "string"
}

// A severity that nobody has heard of is not tolerated.
export function isTolerated(severity: string): boolean {
  return ci.audit.toleratedSeverities.some((tolerated) => tolerated === severity)
}
