import { assertGoldenHash } from "@easter-review-desk-mcp/test-kit/effect/golden-hash"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Result, Stream } from "effect"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { crc32 } from "node:zlib"
import { checkAndExtractArchive } from "../../../src/uploads/archive/index.ts"
import { member, upload, withArchiveFolder } from "./fixtures.ts"
import { writeZip, type ZipMember } from "./zip-writer.ts"

it.effect("extracts both upload sides, a zero-byte member and a large deflated member byte for byte", () =>
  withArchiveFolder(({ zip, target }) => Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const images = upload.sides?.flatMap(({ images }) => images) ?? []
    expect(images).toEqual([
      { path: "regi/390.png", width: 390, commit: "a1b2c3d" },
      { path: "uj/390.png", width: 390, commit: "e4f5a6b" },
    ])
    const files = [
      { name: "regi/390.png", bytes: Buffer.from([137, 80, 78, 71, 0, 1]) },
      { name: "uj/390.png", bytes: Buffer.from([137, 80, 78, 71, 0, 2]) },
      { name: "empty.png", bytes: Buffer.alloc(0) },
      { name: "large.png", bytes: Buffer.alloc(1024 * 1024, 0xa5) },
    ]
    const expected = files.map(({ name, bytes }) => ({ name, bytes, hash: sha256(bytes) }))
    yield* writeZip(zip, files.map(({ name, bytes }) => member(name, bytes, bytes.length > 0 ? 8 : 0)))
    yield* checkAndExtractArchive(zip, images.map(({ path }) => path), target)
    expect((yield* fs.readDirectory(target)).sort()).toEqual(["empty.png", "large.png", "regi", "uj"])
    expect(yield* fs.readDirectory(join(target, "regi"))).toEqual(["390.png"])
    expect(yield* fs.readDirectory(join(target, "uj"))).toEqual(["390.png"])
    for (const { name, bytes, hash } of expected) {
      const actual = yield* fs.readFile(join(target, name))
      expect(Buffer.from(actual).equals(bytes), name).toBe(true)
      assertGoldenHash(actual, hash)
    }
  })))

interface RejectedSample {
  readonly entry: ZipMember
  readonly name: string
  readonly rule: "unsafe-path" | "links-forbidden" | "missing-entry" | "damaged-archive"
  readonly detail: RegExp
  readonly referenced?: readonly string[]
}

const rejects = (title: string, sample: (folder: string) => RejectedSample) => {
  it.effect(`${title} and leaves no extracted or published files`, () =>
    withArchiveFolder(({ folder, zip, target }) => Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const { entry, name, rule, detail, referenced } = sample(folder)
      yield* fs.makeDirectory(target)
      yield* writeZip(zip, [member("first.png", Buffer.from([1, 2, 3])), entry])
      const result = yield* Effect.result(checkAndExtractArchive(zip, referenced ?? ["first.png"], target))
      expect(Result.isFailure(result)).toBe(true)
      if (Result.isFailure(result)) {
        expect(result.failure._tag).toBe("ArchiveError")
        expect(result.failure.name).toBe(name)
        expect(result.failure.rule).toBe(rule)
        expect(result.failure.detail).toMatch(detail)
      }
      expect(yield* fs.readDirectory(target)).toEqual([])
      expect((yield* fs.readDirectory(folder)).sort()).toEqual(["extracted", "upload.zip"])
    })))
}

rejects("names the absolute path and path rule", (folder) => {
  const name = join(folder, "absolute.png")
  return { entry: member(name, Buffer.from([4])), name, rule: "unsafe-path", detail: /absolute path/ }
})

rejects("names the raw parent segment and path rule", () => {
  const name = "nested/../parent.png"
  return { entry: member(Buffer.from(name), Buffer.from([4])), name, rule: "unsafe-path", detail: /relative path/ }
})

rejects("names the symlink and the link rule", () => {
  const name = "link.png"
  const entry = { ...member(name, Buffer.from("first.png")), mode: 0o120777 }
  return { entry, name, rule: "links-forbidden", detail: /symbolic links are forbidden/i }
})

rejects("names the missing upload reference and the missing-file rule", () => {
  const name = "uj/390.png"
  return {
    entry: member("regi/390.png", Buffer.from([4])), name, rule: "missing-entry", detail: /no file entry/i,
    referenced: upload.sides?.flatMap(({ images }) => images.map(({ path }) => path)) ?? [],
  }
})

rejects("treats a referenced directory as a missing file", () => {
  const name = "uj/"
  return { entry: member(name, Buffer.alloc(0)), name, rule: "missing-entry", detail: /no file entry/i, referenced: [name] }
})

rejects("names the corrupt deflate member and the decompression error", () => {
  const name = "invalid-deflate.png"
  const entry = { ...member(name, Buffer.from([4]), 8), packed: [Buffer.from([0x07])], packedSize: 1 }
  return { entry, name, rule: "damaged-archive", detail: /invalid block type/i }
})

rejects("names the corrupt stored member and the CRC-32 mismatch", () => {
  const name = "invalid-crc.png"
  const entry = { ...member(name, Buffer.from([4])), packed: [Buffer.from([5])] }
  return { entry, name, rule: "damaged-archive", detail: /CRC-32 mismatch/ }
})

rejects("names the corrupt stored header and the size mismatch", () => {
  const name = "invalid-size.png"
  const entry = { ...member(name, Buffer.from([4])), size: 2 }
  return { entry, name, rule: "damaged-archive", detail: /size mismatch/ }
})

it.effect("extracts exactly one 135266304-byte stored member with the source SHA-256", () =>
  withArchiveFolder(({ zip, target }) => Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const name = "large.png"
    const size = 135266304
    const block = Buffer.alloc(1024 * 1024)
    for (let index = 0; index < block.length; index++) block[index] = (index * 31 + (index >>> 9)) & 0xff
    const blocks = function* () {
      for (let index = 0; index < 129; index++) yield block
    }
    const sourceHash = createHash("sha256")
    let checksum = 0
    for (const bytes of blocks()) {
      sourceHash.update(bytes)
      checksum = crc32(bytes, checksum)
    }
    const expected = sourceHash.digest("hex")
    yield* writeZip(zip, [{ name, size, packedSize: size, checksum, method: 0, mode: 0o100644, packed: blocks() }])
    yield* checkAndExtractArchive(zip, [name], target)
    expect(yield* fs.readDirectory(target)).toEqual([name])
    const path = join(target, name)
    expect((yield* fs.stat(path)).size).toBe(135266304n)
    const actual = createHash("sha256")
    yield* Stream.runForEach(fs.stream(path, { chunkSize: 4_194_304 }), (bytes) => Effect.sync(() => { actual.update(bytes) }))
    expect(actual.digest("hex")).toBe(expected)
  })), 30_000)

it.effect("extracts exactly the 4096 named members with their source sizes and SHA-256 values", () =>
  withArchiveFolder(({ zip, target }) => Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const names = Array.from({ length: 4096 }, (_, index) => `picture-${String(index).padStart(4, "0")}.png`)
    const files = names.map((name, index) => {
      const bytes = Buffer.from(`sample media ${String(index)}`)
      return { name, bytes, hash: sha256(bytes) }
    })
    yield* writeZip(zip, files.map(({ name, bytes }) => member(name, bytes)))
    yield* checkAndExtractArchive(zip, names, target)
    const actual = yield* fs.readDirectory(target)
    expect(actual).toHaveLength(4096)
    expect(actual.sort()).toEqual(names)
    for (const { name, bytes, hash } of files) {
      const extracted = yield* fs.readFile(join(target, name))
      expect(extracted, name).toHaveLength(bytes.length)
      assertGoldenHash(extracted, hash)
    }
  })), 30_000)

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
