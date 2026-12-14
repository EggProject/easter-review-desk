import { Effect, Stream } from "effect"
import { openPromise, type Entry, type ZipFile } from "yauzl"
import { ArchiveError, archiveError } from "./error.ts"

export const openZip = (path: string) => Effect.acquireRelease(
  Effect.tryPromise({
    // Validate sizes with the entry in hand so even a stored size mismatch has a name.
    try: () => openPromise(path, { autoClose: false, decodeStrings: false, validateEntrySizes: false }),
    catch: archiveError(path, "damaged-archive"),
  }),
  (zip) => Effect.sync(() => { zip.close() }),
)

export const readEntries = (zip: ZipFile, path: string) =>
  Stream.fromAsyncIterable(zip.eachEntry(), archiveError(path, "damaged-archive"))

export const readMember = Effect.fnUntraced(function* (zip: ZipFile, entry: Entry, name: string) {
  const damaged = archiveError(name, "damaged-archive")
  const readable = yield* Effect.acquireRelease(
    Effect.tryPromise({ try: () => zip.openReadStreamPromise(entry), catch: damaged }),
    (stream) => Effect.sync(() => { stream.destroy() }),
  )
  return Stream.fromAsyncIterable<unknown, ArchiveError>(readable, damaged).pipe(
    Stream.mapEffect((chunk) => chunk instanceof Uint8Array
      ? Effect.succeed(chunk)
      : Effect.fail(damaged("Expected binary member data"))),
  )
})
