import { storageLayer } from "../../../src/settings.ts"
import { join } from "node:path"
import { Readable } from "node:stream"
import { crc32 } from "node:zlib"
import { expect, it, vi } from "@effect/vitest"
import { Effect, FileSystem, PlatformError, Result, Sink } from "effect"
import { Entry, fromBufferPromise } from "yauzl"
import { publishEntries } from "@easter-review-desk/review-operations/extract"

it.effect.each(["success", "write-failure", "source-failure"] as const)(
  "writes bounded batches through the archive sink (%s)",
  (outcome) => Effect.gen(function* () {
    const name = "member.bin"
    const chunks = Array.from({ length: 67 }, (_, index) => Buffer.alloc(index % 5 + 1, index))
    const bytes = Buffer.concat(chunks)
    const entry = Object.assign(new Entry(), { uncompressedSize: bytes.length, crc32: crc32(bytes) })
    const endOfDirectory = Buffer.alloc(22)
    endOfDirectory.writeUInt32LE(0x06054b50)
    const zip = yield* Effect.promise(() => fromBufferPromise(endOfDirectory, { lazyEntries: true }))
    let consumed = 0
    const source = function* () {
      for (const chunk of chunks) {
        consumed++
        yield chunk
      }
      if (outcome === "source-failure") throw new Error("Member read failed")
    }
    const readable = Readable.from(source(), { highWaterMark: 1 })
    const stream = vi.spyOn(zip, "openReadStreamPromise").mockResolvedValue(readable)
    yield* Effect.addFinalizer(() => Effect.sync(() => { stream.mockRestore() }))

    const staging = join("fixture", "staging")
    const target = join("fixture", "published")
    const release = vi.fn(() => Effect.void)
    const rename = vi.fn(() => Effect.void)
    const writes: Uint8Array[] = []
    const writeError = PlatformError.systemError({ _tag: "PermissionDenied", module: "FileSystem", method: "writeAll" })
    const fs = FileSystem.makeNoop({
      makeDirectory: () => Effect.void,
      makeTempDirectoryScoped: () => Effect.acquireRelease(Effect.succeed(staging), release),
      rename,
      sink: (path, options) => {
        expect(path).toBe(join(staging, name))
        expect(options?.flag).toBe("wx")
        return Sink.forEach((batch: Uint8Array) => {
          if (writes.length === 0) expect(consumed).toBeLessThan(chunks.length)
          writes.push(batch)
          return outcome === "write-failure" && writes.length === 2 ? Effect.fail(writeError) : Effect.void
        })
      },
    })
    const result = yield* publishEntries(zip, [{ entry, name, directory: false }], target).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provide(storageLayer),
      Effect.result,
    )
    expect(writes).toEqual([Buffer.concat(chunks.slice(0, 64)), Buffer.concat(chunks.slice(64))])
    expect(release).toHaveBeenCalledOnce()
    expect(readable.destroyed).toBe(true)
    if (outcome === "success") {
      expect(Result.isSuccess(result)).toBe(true)
      expect(rename).toHaveBeenCalledOnce()
    } else {
      const failure = outcome === "write-failure"
        ? { rule: "filesystem", detail: writeError.message }
        : { rule: "damaged-archive", detail: "Member read failed" }
      expect(result).toMatchObject({ _tag: "Failure", failure: { _tag: "ArchiveError", name, ...failure } })
      expect(rename).not.toHaveBeenCalled()
    }
  }),
)
