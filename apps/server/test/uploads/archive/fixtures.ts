import { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Schema } from "effect"
import { join } from "node:path"
import { crc32, deflateRawSync } from "node:zlib"
import type { ZipMember } from "./zip-writer.ts"

export const member = (name: ZipMember["name"], bytes: Buffer, method: 0 | 8 = 0): ZipMember => {
  const packed = method === 8 ? deflateRawSync(bytes) : bytes
  return { name, size: bytes.length, packedSize: packed.length, checksum: crc32(bytes), method, mode: 0o100644, packed: [packed] }
}

export const upload = Schema.decodeUnknownSync(UploadMeta)({
  sessionId: "sample",
  title: "Product card",
  question: "Ready?",
  kind: "before-after",
  issueKey: "sample",
  page: "card",
  tags: [],
  sides: [
    { id: "a", label: "Before", images: [{ path: "regi/390.png", width: 390, commit: "a1b2c3d" }] },
    { id: "b", label: "After", images: [{ path: "uj/390.png", width: 390, commit: "e4f5a6b" }] },
  ],
})

export const withArchiveFolder = <A, E, R>(use: (paths: {
  folder: string
  zip: string
  target: string
}) => Effect.Effect<A, E, R>) => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  return yield* use({ folder, zip: join(folder, "upload.zip"), target: join(folder, "extracted") })
})).pipe(Effect.provide(BunFileSystem.layer))
