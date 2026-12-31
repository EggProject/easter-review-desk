import { availableParallelism } from "node:os"
import { getDefaultHighWaterMark } from "node:stream"
import { closeSync, openSync } from "node:fs"
import { Effect, Stream } from "effect"
import { fromBufferPromise, fromFdPromise, type Entry, type ZipFile } from "yauzl"
import { ArchiveError, archiveError } from "./error.ts"

export type ArchiveSource = Bun.BunFile | Buffer

export const openZip = (path: string) => Effect.acquireRelease(
  Effect.tryPromise({
    // Validate sizes with the entry in hand so even a stored size mismatch has a name.
    try: async () => {
      const fd = openSync(path, "r")
      const options = { autoClose: false, decodeStrings: false, validateEntrySizes: false }
      let ownedByZip = false
      try {
        const source = Bun.file(fd)
        // Reuse the memory budget of one batch of stored members. Tiny entries
        // otherwise require separate descriptor reads for every header and body.
        if (source.size <= availableParallelism() * getDefaultHighWaterMark(false)) {
          const bytes = Buffer.from(await source.slice(0, source.size).arrayBuffer())
          const zip = await fromBufferPromise(bytes, options)
          return { zip, source: bytes }
        }
        const zip = await fromFdPromise(fd, options)
        ownedByZip = true
        return { zip, source }
      } finally {
        if (!ownedByZip) closeSync(fd)
      }
    },
    catch: archiveError(path, "damaged-archive"),
  }),
  ({ zip }) => Effect.sync(() => { zip.close() }),
)

export const readEntries = (zip: ZipFile, path: string) =>
  Stream.fromAsyncIterable(zip.eachEntry(), archiveError(path, "damaged-archive"))

export const readMember = Effect.fnUntraced(function* (zip: ZipFile, entry: Entry, name: string, source?: ArchiveSource) {
  const damaged = archiveError(name, "damaged-archive")
  // Stored entries need no inflater. Keep yauzl's local header and bounds
  // checks, then stream the exact range from the same open descriptor.
  if (source && entry.compressionMethod === 0 && !entry.isEncrypted()) {
    const { fileDataStart } = yield* Effect.tryPromise({
      try: () => zip.readLocalFileHeaderPromise(entry, { minimal: true }),
      catch: damaged,
    })
    if (Buffer.isBuffer(source)) return source.subarray(fileDataStart, fileDataStart + entry.compressedSize)
    const range = source.slice(fileDataStart, fileDataStart + entry.compressedSize)
    if (entry.compressedSize <= getDefaultHighWaterMark(false)) {
      return yield* Effect.tryPromise({ try: () => range.bytes(), catch: damaged })
    }
    return Stream.fromReadableStream({
      evaluate: () => range.stream(),
      onError: damaged,
    })
  }
  // Start inflation only once the sink is ready to consume stream errors.
  return Stream.unwrap(Effect.gen(function* () {
    const readable = yield* Effect.acquireRelease(
      Effect.tryPromise({ try: () => zip.openReadStreamPromise(entry), catch: damaged }),
      (stream) => Effect.sync(() => { stream.destroy() }),
    )
    return Stream.fromAsyncIterable<unknown, ArchiveError>(readable, damaged).pipe(
      Stream.mapEffect((chunk) => chunk instanceof Uint8Array
        ? Effect.succeed(chunk)
        : Effect.fail(damaged("Expected binary member data"))),
    )
  }))
})
