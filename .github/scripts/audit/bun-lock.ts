import { isRecord } from "./guards.ts"

// What a lockfile of Bun has for each package: a list that begins with the name of the package and the place that it comes from.
export type BunPackages = Readonly<Record<string, readonly [string, ...unknown[]]>>

export function isBunPackages(value: unknown): value is BunPackages {
  return isRecord(value) && Object.values(value).every((entry) => Array.isArray(entry) && typeof entry[0] === "string")
}

// Bun writes a comma after the last entry of a list, which JSON does not have. A text stays as it is.
const TEXT_OR_LAST_COMMA = /("(?:[^"\\]|\\.)*")|,(?=\s*[\]}])/gu
// A version of the registry, or a folder of the repository itself.
const JUDGED = /^(?:@[^@/\s]+\/)?[^@/\s]+@(?:\d+\.\d+\.\d+(?:[-+][\w.+-]+)?|workspace:.+)$/u

// The command bun audit asks the registry only about the packages of the registry. It leaves out one from a repository, a web address or an archive, and says nothing.
export function unjudgedPackages(lockFile: string): readonly string[] {
  const content: unknown = JSON.parse(lockFile.replace(TEXT_OR_LAST_COMMA, (_match, text?: string) => text ?? ""))
  if (!isRecord(content) || !isBunPackages(content.packages)) throw new Error("The lockfile has no list of packages in the form that this check knows.")
  return Object.values(content.packages).map(([place]) => place).filter((place) => !JUDGED.test(place))
}
