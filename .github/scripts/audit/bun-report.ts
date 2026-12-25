import { isAdvisory, type Advisory } from "./advisories.ts"
import { isRecord } from "./guards.ts"

export interface BunAdvisory extends Advisory {
  readonly vulnerable_versions: string
}

// What bun audit --json prints: the answer of the registry, which has the advisories by the name of the package. The options that ignore an advisory only change the exit status.
export type BunReport = Readonly<Record<string, readonly BunAdvisory[]>>

export function isBunAdvisory(value: unknown): value is BunAdvisory {
  return isAdvisory(value) && "vulnerable_versions" in value && typeof value.vulnerable_versions === "string"
}

export function isBunReport(value: unknown): value is BunReport {
  return isRecord(value) && Object.values(value).every((advisories) => Array.isArray(advisories) && advisories.every(isBunAdvisory))
}

// The identifier with which bun audit ignores an advisory is the last part of its address.
export function identifierOf({ url }: Advisory): string {
  return url.slice(url.lastIndexOf("/") + 1)
}
