import { config, storage } from "../../../src/settings.ts"
import { join } from "node:path"
import { crc32 } from "node:zlib"
import { expect, it } from "@effect/vitest"
import { UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { Effect, FileSystem, Schema } from "effect"
import { HttpServer } from "effect/http"
import { writeZip } from "@easter-review-desk/test-fixtures/server/uploads/archive/zip-writer"
import { bunDefaultBodyLimit, intakeServer } from "./http.ts"
import { base, form, json, uploadHeaders } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { readState } from "./state.ts"
import { inIntakeStore } from "./store.ts"

it.effect("validates and commits a valid multipart ZIP larger than Bun's default limit over a real Bun listener", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const src = "recordings/large.mp4"
    const size = config.tests.recordingBytes
    const block = Buffer.alloc(config.tests.blockBytes, 37)
    const blocks = function* () {
      for (let offset = 0; offset < size; offset += block.length) yield block
    }
    let checksum = 0
    const hasher = new Bun.CryptoHasher("sha256")
    for (const bytes of blocks()) {
      checksum = crc32(bytes, checksum)
      hasher.update(bytes)
    }
    const path = join(folder, "large.zip")
    yield* writeZip(path, [{ name: src, size, packedSize: size, checksum, method: 0, mode: 0o100644, packed: blocks() }])
    const archive = Bun.file(path, { type: "application/zip" })
    expect(archive.size).toBeGreaterThan(bunDefaultBodyLimit)
    yield* HttpServer.addressFormattedWith((url) => Effect.gen(function* () {
      const body = form({ ...base, kind: "video", src }, ["large.zip", archive])
      const response = yield* Effect.tryPromise(() => fetch(new URL("/api/reviews/", url), { method: "POST", headers: uploadHeaders, body }))
      const result = yield* json(response)
      expect(response.status, JSON.stringify(result)).toBe(200)
      const { reviewId, round } = Schema.decodeUnknownSync(UploadResponse)(result)
      expect(round).toBe(1)
      const saved = yield* readState(reviewId)
      expect(saved.src).toBe(src)
      expect(saved.media.files).toHaveLength(1)
      const entry = saved.media.files[0]
      if (entry === undefined) throw new Error("Missing large archive member")
      expect(entry).toMatchObject({ path: src, hash: hasher.digest("hex") })
      expect((yield* fs.stat(join(folder, storage.media, entry.name))).size).toBe(BigInt(size))
    })).pipe(Effect.provide(intakeServer))
  })))
