import { config, storage } from "../../src/settings.ts"
import { reviewsRoutes, uploadHeader } from "@easter-review-desk/http-contract/reviews/group"
import { createHash } from "node:crypto"
import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { SnapshotResponse, UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { rawUploadLimit } from "@easter-review-desk/http-contract/reviews/upload-limit"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, Schema } from "effect"
import { base, decide, form, json, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { writeChunks, zipChunks } from "@easter-review-desk/test-fixtures/server/uploads/archive/zip-writer"
import { rows } from "../tasks/database.ts"
import { entry } from "./bundled-entry.ts"
import { start } from "./process.ts"

type ProcessRequest = Effect.Success<ReturnType<typeof start>>

const durableState = Effect.fnUntraced(function* (folder: string) {
  const entries = yield* Effect.promise(() => rows(folder, `
    SELECT (SELECT count(*)::int FROM review_identity) AS items,
           (SELECT count(*)::int FROM review_round) AS rounds,
           (SELECT count(*)::int FROM review_decision) AS decisions
  `))
  const media = yield* Effect.promise(() => readdir(join(folder, storage.media), { recursive: true }))
  return { entries, media: media.sort() }
})

const readSnapshot = Effect.fnUntraced(function* (request: ProcessRequest, reviewId: string) {
  const response = yield* request(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(reviewId)))
  expect(response.status).toBe(200)
  return yield* json(response)
})

const recording = (meta: { readonly src: string; readonly reviewId?: string }, size: number) => {
  const boundary = "review-desk-limit-upload"
  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="meta"\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${meta.src}"\r\nContent-Type: video/mp4\r\n\r\n`,
  )
  const trailer = Buffer.from(`\r\n--${boundary}--\r\n`)
  const bytes = Buffer.alloc(size, 43)
  const totalBytes = preamble.length + bytes.length + trailer.length
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(preamble)
      for (let offset = 0; offset < size; offset += config.tests.blockBytes) {
        controller.enqueue(bytes.subarray(offset, offset + config.tests.blockBytes))
      }
      controller.enqueue(trailer)
      controller.close()
    },
  })
  const request: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: {
      "content-type": `multipart/form-data; boundary=${boundary}`,
      [uploadHeader.name]: uploadHeader.value,
    },
    body,
    duplex: "half",
  }
  return { request, totalBytes, contentHash: createHash("sha256").update(bytes).digest("hex") }
}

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

it.live("reads one streamed multipart body at the raw content limit with metadata and overhead and serves the exact bytes", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const request = yield* start(folder, entry)
    const src = "limit.mp4"
    const summary = "Recording at the limit"
    const meta = { ...base, kind: "video", src, summary }
    const payload = recording(meta, rawUploadLimit)
    // The content sits at the limit while the metadata and boundaries make the request larger.
    expect(payload.totalBytes).toBeGreaterThan(rawUploadLimit)
    const response = yield* request(reviewsRoutes.upload, payload.request)
    expect(response.status, `Multipart body ${String(payload.totalBytes)}`).toBe(200)
    expect(response.headers.get("content-type")?.split(";")[0]).toBe("application/json")
    const result = yield* json(response)
    const { reviewId } = Schema.decodeUnknownSync(UploadResponse)(result)
    expect(result).toStrictEqual({ reviewId, round: 1, warnings: [], earlierDecisions: [], summary })

    const snapshot = Schema.decodeUnknownSync(SnapshotResponse)(yield* json(yield* request(
      reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(reviewId)),
    )))
    expect(snapshot.rounds).toMatchObject([{ n: 1, summary }])
    if (snapshot.kind !== "video") throw new Error("Expected a saved video")
    const media = yield* request(snapshot.src)
    expect(media.status).toBe(200)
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
    expect(actual).toStrictEqual({ length: rawUploadLimit, hash: payload.contentHash })
  })))

it.live("refuses one byte over the raw content limit through the production listener with a decided history intact and no staged or partial files", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const request = yield* start(folder, entry)
    const previous = yield* upload(request, form({ ...base, kind: "video", src: "card.mp4" },
      ["card.mp4", new Blob([new Uint8Array(64).fill(9)])]), "previous video")
    yield* decide(request, previous.reviewId, "Keep the recording.")
    const before = yield* durableState(folder)
    expect(before.entries).toStrictEqual([{ items: 1, rounds: 1, decisions: 1 }])
    expect(before.media).toHaveLength(2)
    const beforeSnapshot = yield* readSnapshot(request, previous.reviewId)
    const meta = { ...base, kind: "video", src: "card.mp4", summary: "Over the content limit" }
    for (const [label, reviewId] of [
      ["new review", undefined],
      ["correction", previous.reviewId],
    ] as const) {
      const payload = recording(reviewId === undefined ? meta : { ...meta, reviewId }, rawUploadLimit + 1)
      expect(payload.totalBytes, label).toBeGreaterThan(rawUploadLimit + 1)
      const response = yield* request(reviewsRoutes.upload, payload.request)
      const result = yield* json(response)
      expect(response.status, label).toBe(422)
      expect(response.headers.get("content-type")?.split(";")[0], label).toBe("application/json")
      expect(result, label).toStrictEqual({ _tag: "UploadRefused", reason: "zip", message: "The upload must be a ZIP." })
      const after = yield* durableState(folder)
      expect(after, label).toStrictEqual(before)
      expect(yield* readSnapshot(request, previous.reviewId), label).toStrictEqual(beforeSnapshot)
    }
  })))
