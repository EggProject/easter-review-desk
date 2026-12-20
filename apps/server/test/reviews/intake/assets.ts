import { storage } from "../../../src/config.ts"
import { join } from "node:path"
import { crc32 } from "node:zlib"
import { Effect, FileSystem } from "effect"
import sharp from "sharp"
import { writeZip, type ZipMember } from "../../uploads/archive/zip-writer.ts"

export const picture = (width: number, color: number) => Effect.promise(() => sharp({
  create: { width, height: 24, channels: 3, background: { r: color, g: 80, b: 120 } },
}).png().toBuffer())

export const member = (name: string, bytes: Uint8Array): ZipMember => ({
  name, size: bytes.length, packedSize: bytes.length, checksum: crc32(bytes), method: 0,
  mode: 0o100644, packed: [bytes],
})

export const zipFile = Effect.fnUntraced(function* (folder: string, members: readonly ZipMember[]) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* fs.makeTempFileScoped({ directory: folder })
  yield* writeZip(path, members)
  return Bun.file(path, { type: "application/zip" })
})

export const hash = (bytes: Uint8Array) =>
  new Bun.CryptoHasher("sha256").update(bytes).digest("hex")

export const readMedia = Effect.fnUntraced(function* (
  folder: string, files: readonly { readonly name: string; readonly path: string; readonly hash: string }[], path: string,
) {
  const fs = yield* FileSystem.FileSystem
  const file = files.find((entry) => entry.path === path)
  if (file === undefined) return yield* Effect.die(new Error(`No stored media for ${path}`))
  const bytes = yield* fs.readFile(join(folder, storage.media, file.name))
  return { ...file, bytes }
})
