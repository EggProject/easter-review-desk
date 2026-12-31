import { Effect } from "effect"
import { getFileNameLowLevel, validateFileName, type Entry } from "yauzl"
import { ArchiveError } from "./error.ts"

export interface CheckedEntry {
  readonly entry: Entry
  readonly name: string
  readonly directory: boolean
}

const pathViolation = (name: string) => validateFileName(name) ?? (
  name.includes("\0") || name.split("/").every((part) => part === "" || part === ".")
    ? "Expected a relative file or directory path"
    : null
)

export const checkEntry = Effect.fnUntraced(function* (entry: Entry) {
  const rawName = getFileNameLowLevel(entry.generalPurposeBitFlag, entry.fileNameRaw, [], true)
  const rawViolation = pathViolation(rawName)
  if (rawViolation !== null) {
    return yield* new ArchiveError({ name: rawName, rule: "unsafe-path", detail: rawViolation })
  }
  const name = getFileNameLowLevel(entry.generalPurposeBitFlag, entry.fileNameRaw, entry.extraFields, true)
  const violation = pathViolation(name)
  if (violation !== null) {
    return yield* new ArchiveError({ name, rule: "unsafe-path", detail: violation })
  }
  const unixType = (entry.externalFileAttributes >>> 16) & 0o170000
  if (unixType === 0o120000) {
    return yield* new ArchiveError({ name, rule: "links-forbidden", detail: "Symbolic links are forbidden" })
  }
  if (entry.compressionMethod === 0 && !entry.isEncrypted() && entry.compressedSize !== entry.uncompressedSize) {
    return yield* new ArchiveError({ name, rule: "damaged-archive", detail: "Stored member size mismatch" })
  }
  const directory = name.endsWith("/") || unixType === 0o040000 || (entry.externalFileAttributes & 0x10) !== 0
  return { entry, name, directory } satisfies CheckedEntry
})
