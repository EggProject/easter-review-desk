import { StorageSettings } from "@easter-review-desk/storage/settings"
import { availableParallelism } from "node:os"
import { dirname, join, resolve } from "node:path"
import { crc32 } from "node:zlib"
import { Effect, FileSystem, Stream } from "effect"
import type { ZipFile } from "yauzl"
import type { CheckedEntry } from "./entry-rules.ts"
import { archiveError } from "./error.ts"
import { type ArchiveSource, readMember } from "./reader.ts"

const extractMember = Effect.fnUntraced(function* (zip: ZipFile, member: CheckedEntry, staging: string, source?: ArchiveSource) {
  const config = yield* StorageSettings
  const fs = yield* FileSystem.FileSystem
  const { entry, name, directory } = member
  const destination = join(staging, name)
  const filesystem = archiveError(name, "filesystem")
  const damaged = archiveError(name, "damaged-archive")
  const parent = directory ? destination : dirname(destination)
  if (parent !== staging) yield* fs.makeDirectory(parent, { recursive: true }).pipe(Effect.mapError(filesystem))
  let size = 0
  let checksum = 0
  const data = yield* readMember(zip, entry, name, source)
  if (data instanceof Uint8Array) {
    size = data.length
    checksum = crc32(data)
  } else {
    const bytes = data.pipe(Stream.tap((chunk) => {
      size += chunk.length
      checksum = crc32(chunk, checksum)
      return size > entry.uncompressedSize ? Effect.fail(damaged("Uncompressed size mismatch")) : Effect.void
    }))
    if (directory) {
      yield* Stream.runDrain(bytes)
    } else {
      const batches = bytes.pipe(Stream.grouped(config.archiveBatchChunks), Stream.map((chunks) => Buffer.concat(chunks)))
      yield* Stream.run(batches, fs.sink(destination, { flag: "wx" })).pipe(
        Effect.mapError((error) => error._tag === "ArchiveError" ? error : filesystem(error)),
      )
    }
  }
  if (size !== entry.uncompressedSize) return yield* damaged("Uncompressed size mismatch")
  if (checksum !== entry.crc32) return yield* damaged("CRC-32 mismatch")
  return !directory && data instanceof Uint8Array ? data : undefined
}, Effect.scoped)

export const publishEntries = Effect.fnUntraced(function* (
  zip: ZipFile,
  entries: readonly CheckedEntry[],
  targetFolder: string,
  source?: ArchiveSource,
) {
  const config = yield* StorageSettings
  const fs = yield* FileSystem.FileSystem
  const target = resolve(targetFolder)
  const filesystem = archiveError(targetFolder, "filesystem")
  const staging = yield* fs.makeTempDirectoryScoped({ directory: dirname(target), prefix: config.storage.archivePrefix }).pipe(
    Effect.mapError(filesystem),
  )
  // Slices share a descriptor, so read in archive order. Overlap only
  // exclusive writes of bounded buffers, draining before dependent paths.
  const capacity = availableParallelism()
  const pending = new Map<string, Uint8Array>()
  const flush = Effect.fnUntraced(function* () {
    yield* Effect.forEach(pending, ([name, data]) =>
      fs.writeFile(join(staging, name), data, { flag: "wx" }).pipe(Effect.mapError(archiveError(name, "filesystem"))),
    { concurrency: Math.min(capacity, config.archiveWriteConcurrency), discard: true })
    pending.clear()
  })
  for (const entry of entries) {
    const { name, directory } = entry
    if (pending.size && (directory || name.includes("/") || pending.has(name))) yield* flush()
    const bytes = yield* extractMember(zip, entry, staging, source)
    if (bytes) pending.set(name, bytes)
    if (pending.size >= capacity || (pending.size && name.includes("/"))) yield* flush()
  }
  if (pending.size) yield* flush()
  yield* fs.rename(staging, target).pipe(Effect.mapError(filesystem))
}, Effect.scoped)
