import { Effect } from "effect"
import type { CheckedEntry } from "./entry-rules.ts"
import { ArchiveError } from "./error.ts"

export const checkReferences = Effect.fnUntraced(function* (
  entries: readonly CheckedEntry[],
  referencedNames: readonly string[],
) {
  const fileNames = new Set(entries.filter(({ directory }) => !directory).map(({ name }) => name))
  for (const name of referencedNames) {
    if (!fileNames.has(name)) {
      return yield* new ArchiveError({ name, rule: "missing-entry", detail: "No file entry has this name" })
    }
  }
})
