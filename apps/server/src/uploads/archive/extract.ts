import { dirname, join, resolve } from "node:path"
import { crc32 } from "node:zlib"
import { Effect, FileSystem, Stream } from "effect"
import type { ZipFile } from "yauzl"
import type { CheckedEntry } from "./entry-rules.ts"
import { archiveError } from "./error.ts"
import { readMember } from "./reader.ts"

const extractMember = Effect.fnUntraced(function* (zip: ZipFile, member: CheckedEntry, staging: string) {
  const fs = yield* FileSystem.FileSystem
  const { entry, name, directory } = member
  const destination = join(staging, name)
  const filesystem = archiveError(name, "filesystem")
  const damaged = archiveError(name, "damaged-archive")
  yield* fs.makeDirectory(directory ? destination : dirname(destination), { recursive: true }).pipe(
    Effect.mapError(filesystem),
  )
  let size = 0
  let checksum = 0
  const bytes = Stream.unwrap(readMember(zip, entry, name)).pipe(Stream.tap((chunk) => {
    size += chunk.length
    checksum = crc32(chunk, checksum)
    return size > entry.uncompressedSize ? Effect.fail(damaged("Uncompressed size mismatch")) : Effect.void
  }))

  if (directory) {
    yield* Stream.runDrain(bytes)
  } else {
    const batches = bytes.pipe(Stream.grouped(64), Stream.map((chunks) => Buffer.concat(chunks)))
    yield* Stream.run(batches, fs.sink(destination, { flag: "wx" })).pipe(
      Effect.mapError((error) => error._tag === "ArchiveError" ? error : filesystem(error)),
    )
  }
  if (size !== entry.uncompressedSize) return yield* damaged("Uncompressed size mismatch")
  if (checksum !== entry.crc32) return yield* damaged("CRC-32 mismatch")
})

export const publishEntries = Effect.fnUntraced(function* (
  zip: ZipFile,
  entries: readonly CheckedEntry[],
  targetFolder: string,
) {
  const fs = yield* FileSystem.FileSystem
  const target = resolve(targetFolder)
  const filesystem = archiveError(targetFolder, "filesystem")
  const staging = yield* fs.makeTempDirectoryScoped({ directory: dirname(target), prefix: ".archive-" }).pipe(
    Effect.mapError(filesystem),
  )
  for (const entry of entries) yield* extractMember(zip, entry, staging)
  yield* fs.rename(staging, target).pipe(Effect.mapError(filesystem))
}, Effect.scoped)
