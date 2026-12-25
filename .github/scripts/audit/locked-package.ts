import { isOptionalString, isRecord } from "./guards.ts"

// An entry of a lockfile of npm: a package, or a link to a folder. npm accepts every value that JavaScript takes for true as the value of link.
export interface LockedPackage extends Readonly<Record<string, unknown>> {
  readonly integrity?: string | undefined
  readonly link?: unknown
  readonly name?: string | undefined
  readonly resolved?: string | undefined
  readonly version?: string | undefined
}

// The entries of a lockfile, by the folder that each package is installed in.
export type Packages = Readonly<Record<string, LockedPackage>>

export function isLockedPackage(value: unknown): value is LockedPackage {
  return isRecord(value) && [value.integrity, value.name, value.resolved, value.version].every(isOptionalString)
}

export function isPackages(value: unknown): value is Packages {
  return isRecord(value) && Object.values(value).every(isLockedPackage)
}
