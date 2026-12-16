import { BunFileSystem } from "@effect/platform-bun"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { crc32 } from "node:zlib"
import { SnapshotResponse, UploadResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, FileSystem, Schema, Stream } from "effect"
import { base, json } from "../reviews/intake/requests.ts"
import { writeZip } from "../uploads/archive/zip-writer.ts"
import { start } from "./process.ts"

it.live("commits an unrestricted multipart ZIP through the production listener and serves the exact recording", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const server = yield* Effect.forkScoped(start(folder), { startImmediately: true })
    const fs = yield* FileSystem.FileSystem
    const src = "recordings/large.mp4"
    const size = 135_266_304
    const block = Buffer.alloc(1024 * 1024, 37)
    const blocks = function* () {
      for (let offset = 0; offset < size; offset += block.length) yield block
    }
    const hash = createHash("sha256")
    let checksum = 0
    for (const bytes of blocks()) {
      checksum = crc32(bytes, checksum)
      hash.update(bytes)
    }
    const expectedHash = hash.digest("hex")
    const archive = join(folder, "large.zip")
    yield* writeZip(archive, [{ name: src, size, packedSize: size, checksum, method: 0, mode: 0o100644, packed: blocks() }])
    const summary = "Recording for review"
    const boundary = "review-desk-large-upload"
    const meta = JSON.stringify({ ...base, kind: "video", src, summary })
    const preamble = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="meta"\r\n\r\n${meta}\r\n` +
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="large.zip"\r\nContent-Type: application/zip\r\n\r\n`,
    )
    const trailer = Buffer.from(`\r\n--${boundary}--\r\n`)
    const multipart = join(folder, "multipart")
    yield* Stream.run(
      Stream.make(preamble).pipe(Stream.concat(fs.stream(archive, { chunkSize: 4_194_304 })), Stream.concat(Stream.make(trailer))),
      fs.sink(multipart),
    )
    const body = Bun.file(multipart)
    const contentLength = String(body.size)
    expect(body.size).toBe(preamble.byteLength + Bun.file(archive).size + trailer.byteLength)
    expect(body.size).toBeGreaterThan(134_217_728)
    const request = yield* Fiber.join(server)
    const response = yield* request("/api/reviews", {
      method: "POST",
      headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`,
        "content-length": contentLength,
        "x-review-desk": "1",
      },
      body,
    })
    expect(response.status, `Multipart Content-Length ${contentLength}`).toBe(200)
    expect(response.headers.get("content-type")?.split(";")[0]).toBe("application/json")
    const result = yield* json(response)
    const { reviewId } = Schema.decodeUnknownSync(UploadResponse)(result)
    expect(result).toStrictEqual({ reviewId, round: 1, warnings: [], earlierDecisions: [], summary })

    const snapshot = Schema.decodeUnknownSync(SnapshotResponse)(yield* json(yield* request(`/api/reviews/${reviewId}`)))
    expect(snapshot.rounds).toMatchObject([{ n: 1, summary }])
    if (snapshot.kind !== "video") throw new Error("Expected a saved video")
    const media = yield* request(snapshot.src)
    expect(media.status).toBe(200)
    expect(media.headers.get("content-type")).toBe("application/octet-stream")
    const returned = media.body
    if (returned === null) throw new Error("Missing recording body")
    const actual = yield* Effect.tryPromise(async () => {
      const digest = createHash("sha256")
      let length = 0
      for await (const chunk of returned) {
        length += chunk.byteLength
        digest.update(chunk)
      }
      return { length, hash: digest.digest("hex") }
    })
    expect(actual).toStrictEqual({ length: size, hash: expectedHash })
    process.stdout.write(`Multipart Content-Length ${contentLength}, saved recording ${String(size)} bytes, SHA-256 ${expectedHash}\n`)
  })).pipe(Effect.provide(BunFileSystem.layer)))
