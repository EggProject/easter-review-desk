import { Effect, Stream } from "effect"
import { checkEntry } from "./entry-rules.ts"
import { publishEntries } from "./extract.ts"
import { openZip, readEntries } from "./reader.ts"
import { checkReferences } from "./references.ts"

export const checkAndExtractArchive = Effect.fn("uploads.checkAndExtractArchive")(function* (
  zipPath: string,
  referencedNames: readonly string[],
  targetFolder: string,
) {
  const { zip, source } = yield* openZip(zipPath)
  const entries = yield* readEntries(zip, zipPath).pipe(Stream.mapEffect(checkEntry), Stream.runCollect)
  yield* checkReferences(entries, referencedNames)
  yield* publishEntries(zip, entries, targetFolder, source)
}, Effect.scoped)
