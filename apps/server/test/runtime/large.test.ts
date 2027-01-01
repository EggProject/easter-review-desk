import { config } from "../../src/settings.ts"
import { reviewsRoutes, uploadHeader } from "@easter-review-desk/http-contract/reviews/group"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { SnapshotResponse, UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, Schema } from "effect"
import { base, json } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { writeChunks, zipChunks } from "@easter-review-desk/test-fixtures/server/uploads/archive/zip-writer"
import { entry } from "./bundled-entry.ts"
import { start } from "./process.ts"

it.live("commits an unrestricted multipart ZIP through the production listener and serves the exact recording", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const server = yield* Effect.forkScoped(start(folder, entry), { startImmediately: true })
    const src = "recordings/large.mp4"
    const size = config.tests.recordingBytes
    const block = Buffer.alloc(config.tests.blockBytes, 37)
    const blocks = function* () {
      for (let offset = 0; offset < size; offset += block.length) yield block
    }
    const expectedHash = config.tests.recordingSha256
    const archive = zipChunks([{ name: src, size, packedSize: size, checksum: config.tests.recordingCrc32, method: 0, mode: 0o100644, packed: blocks() }])
    const summary = "Recording for review"
    const boundary = "review-desk-large-upload"
    const meta = JSON.stringify({ ...base, kind: "video", src, summary })
    const preamble = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="meta"\r\n\r\n${meta}\r\n` +
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="large.zip"\r\nContent-Type: application/zip\r\n\r\n`,
    )
    const trailer = Buffer.from(`\r\n--${boundary}--\r\n`)
    const multipart = join(folder, "multipart")
    yield* writeChunks(multipart, [preamble, ...archive, trailer])
    const body = Bun.file(multipart)
    const contentLength = String(body.size)
    expect(body.size).toBe(config.tests.multipartBytes)
    expect(body.size).toBeGreaterThan(config.tests.bunBodyLimit)
    const request = yield* Fiber.join(server)
    const response = yield* request(reviewsRoutes.upload, {
      method: "POST",
      headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`,
        "content-length": contentLength,
        [uploadHeader.name]: uploadHeader.value,
      },
      body,
    })
    expect(response.status, `Multipart Content-Length ${contentLength}`).toBe(200)
    expect(response.headers.get("content-type")?.split(";")[0]).toBe("application/json")
    const result = yield* json(response)
    const { reviewId } = Schema.decodeUnknownSync(UploadResponse)(result)
    expect(result).toStrictEqual({ reviewId, round: 1, warnings: [], earlierDecisions: [], summary })

    const snapshot = Schema.decodeUnknownSync(SnapshotResponse)(yield* json(yield* request(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(reviewId)))))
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
  })))
