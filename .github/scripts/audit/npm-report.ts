import { isAdvisory, isTolerated, type Advisory } from "./advisories.ts"
import { isRecord } from "./guards.ts"

interface Repair {
  readonly isSemVerMajor?: unknown
  readonly name: string
  readonly version: string
}

// A package with a vulnerability: the advisories about it, or the names of its dependencies that bring one, and what npm says about the repair: the version of a package of our own to install, whether npm audit fix is enough, or that there is none.
export interface Vulnerability {
  readonly fixAvailable: boolean | Repair
  readonly name: string
  readonly nodes: readonly string[]
  readonly range: string
  // npm states none when it knows the severity of no advisory.
  readonly severity: string | null
  readonly via: readonly (Advisory | string)[]
}

function isRepair(value: unknown): value is Repair {
  return isRecord(value) && typeof value.name === "string" && typeof value.version === "string"
}

export function isVulnerability(value: unknown): value is Vulnerability {
  return isRecord(value) && typeof value.name === "string" && typeof value.range === "string" &&
    (value.severity === null || typeof value.severity === "string") &&
    Array.isArray(value.nodes) && value.nodes.every((node) => typeof node === "string") &&
    Array.isArray(value.via) && value.via.every((cause) => typeof cause === "string" || isAdvisory(cause)) &&
    (typeof value.fixAvailable === "boolean" || isRepair(value.fixAvailable))
}

// Without an answer of the registry npm audit prints another object, or no JSON.
export function readVulnerabilities(output: string): readonly Vulnerability[] {
  let report: unknown
  try {
    report = JSON.parse(output)
  } catch {
    return []
  }
  if (!isRecord(report) || !isRecord(report.vulnerabilities)) return []
  const found = Object.values(report.vulnerabilities)
  return found.every(isVulnerability) ? found : []
}

// npm states the highest severity that it knows, so one that it does not know stands only in the advisory.
export function isBlocking({ severity, via }: Vulnerability): boolean {
  return [severity, ...via.flatMap((cause) => typeof cause === "string" ? [] : [cause.severity])].some((stated) => stated === null || !isTolerated(stated))
}

function repairOf(fix: Vulnerability["fixAvailable"]): string {
  if (typeof fix === "object") return `install ${fix.name} ${fix.version}${fix.isSemVerMajor === true ? ", which is another major version" : ""}`
  return fix ? "npm audit fix --package-lock-only" : "none is known to npm"
}

export function describeVulnerability({ fixAvailable, name, nodes, range, severity, via }: Vulnerability): string[] {
  return [
    `  ${severity ?? "unknown severity"}: ${name} ${range} (${nodes.join(", ")})`,
    ...via.map((cause) => typeof cause === "string" ? `    through ${cause}` : `    ${cause.severity}: ${cause.title}, ${cause.url}`),
    `    repair: ${repairOf(fixAvailable)}`,
  ]
}
