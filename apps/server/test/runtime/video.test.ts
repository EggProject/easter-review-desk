import { storage } from "../../src/config.ts"
import { Database } from "bun:sqlite"
import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { Review } from "@easter-review-desk-mcp/contract/domain/review"
import { SnapshotResponse, UploadRefused, UploadResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Exit, Schema } from "effect"
import { openFrames } from "../events/frames.ts"
import { base, decide, form, json, textItem, upload, uploadHeaders } from "../reviews/intake/requests.ts"
import { rows } from "../tasks/database.ts"
import { entry } from "./bundled-entry.ts"
import { start } from "./process.ts"

const recording = new URL("../../../../packages/test-kit/fixtures/prototype/media/recording.mp4", import.meta.url)
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const decodeUpload = Schema.decodeUnknownSync(UploadResponse)
const decodeSnapshot = Schema.decodeUnknownSync(SnapshotResponse)

const persistedVideo = Schema.Array(Schema.Struct({ review_id: Schema.String, n: Schema.Int }))

it.live("commits an omitted raw source and reads it in a fresh production snapshot", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const request = yield* start(folder, entry)
    const unrelated = yield* upload(request, form(textItem), "unrelated text")
    const bytes = yield* Effect.promise(() => readFile(recording))
    const response = yield* request("/api/reviews/", {
      method: "POST", headers: uploadHeaders,
      body: form({ ...base, kind: "video" }, ["recording.mp4", new Blob([bytes], { type: "video/mp4" })]),
    })
    const body = yield* Effect.promise(() => response.text())
    const intake = rows(folder, "SELECT review_id, n, content, media FROM review_intake WHERE json_extract(content, '$.kind') = 'video'")
    const [persisted] = Schema.decodeUnknownSync(persistedVideo)(intake)
    const stored = yield* Effect.promise(async () => {
      const root = join(folder, storage.media)
      const paths = await readdir(root, { recursive: true, withFileTypes: true })
      return Promise.all(paths.filter((path) => path.isFile()).map(async ({ parentPath, name }) => ({
        name, hash: hash(await readFile(join(parentPath, name))),
      })))
    })
    const item = persisted === undefined ? undefined : yield* request(`/api/reviews/${persisted.review_id}`)
    const itemBody = item === undefined ? undefined : yield* Effect.promise(() => item.text())
    const snapshot = yield* Effect.exit(Effect.scoped(Effect.gen(function* () {
      const next = yield* openFrames(request)
      return yield* next
    })))
    const evidence = {
      bun: Bun.version,
      status: response.status, body,
      identities: rows(folder, "SELECT id FROM review_identity ORDER BY id"),
      rounds: rows(folder, "SELECT review_id, n FROM review_round ORDER BY review_id, n"),
      intake, stored, item: { status: item?.status, body: itemBody }, snapshot,
    }
    expect(response.status, JSON.stringify(evidence)).toBe(200)
    const { reviewId, round } = decodeUpload(JSON.parse(body))
    expect(persisted).toMatchObject({ review_id: reviewId, n: 1 })
    expect(round).toBe(1)
    expect(stored).toStrictEqual([{ name: storage.singleFile, hash: hash(bytes) }])
    expect(item?.status).toBe(200)
    const video = decodeSnapshot(JSON.parse(itemBody ?? "null"))
    if (video.kind !== "video") throw new Error("Expected the saved video")
    expect(video.id).toBe(reviewId)
    const media = yield* request(video.src)
    expect(media.status).toBe(200)
    expect(hash(yield* Effect.promise(() => media.bytes()))).toBe(hash(bytes))
    if (Exit.isFailure(snapshot)) return yield* snapshot
    expect(snapshot.value).toMatchObject({ kind: "snapshot" })
    if (snapshot.value.kind !== "snapshot") throw new Error("Expected a complete snapshot")
    expect(snapshot.value.state.reviews.map(({ id }) => id).sort()).toStrictEqual([reviewId, unrelated.reviewId].sort())
    expect(snapshot.value.state.reviews).toContainEqual(video)
  })))

type Request = Effect.Success<ReturnType<typeof start>>

const checkDesk = Effect.fnUntraced(function* (
  request: Request, reviewId: string, ids: readonly string[], expectedBytes: Uint8Array,
) {
  const response = yield* request(`/api/reviews/${reviewId}`)
  expect(response.status).toBe(200)
  const video = decodeSnapshot(yield* json(response))
  if (video.kind !== "video") throw new Error("Expected the saved video")
  expect(video.id).toBe(reviewId)
  const media = yield* request(video.src)
  expect(media.status).toBe(200)
  expect(hash(yield* Effect.promise(() => media.bytes()))).toBe(hash(expectedBytes))
  const snapshot = yield* Effect.scoped(Effect.flatMap(openFrames(request), (next) => next))
  if (snapshot.kind !== "snapshot") throw new Error("Expected a complete first snapshot")
  expect(snapshot.state.reviews.map(({ id }) => id).sort()).toStrictEqual([...ids].sort())
  expect(snapshot.state.reviews).toContainEqual(Schema.decodeUnknownSync(Review)(video))
  if (video.decision !== undefined) expect(snapshot.state.decisions).toContainEqual(video.decision)
  for (const id of ids.filter((id) => id !== reviewId)) {
    const other = yield* request(`/api/reviews/${id}`)
    expect(other.status).toBe(200)
    expect(decodeSnapshot(yield* json(other)).id).toBe(id)
  }
  return video
})

it.live("keeps decisions and live snapshots readable after refusal, correction and production restart", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const bytes = yield* Effect.promise(() => readFile(recording))
    const revised = Buffer.concat([bytes, Buffer.from("revised")])
    const saved = yield* Effect.scoped(Effect.gen(function* () {
      const request = yield* start(folder, entry)
      const other = yield* upload(request, form(textItem), "unrelated text")
      const meta = { ...base, kind: "video" } as const
      const first = yield* upload(request, form(meta, ["original.mp4", new Blob([bytes])]), "first video")
      const { reviewId } = first
      const decision = yield* decide(request, reviewId, "Keep the original video.")
      const ids = [other.reviewId, reviewId]
      const before = yield* checkDesk(request, reviewId, ids, bytes)
      expect(before.decision).toMatchObject(decision)
      const next = yield* openFrames(request)
      const initial = yield* next
      expect(initial).toMatchObject({ kind: "snapshot", state: { decisions: [decision] } })
      const intake = rows(folder, "SELECT * FROM review_intake ORDER BY review_id, n")
      for (const id of [undefined, reviewId]) {
        const input = { ...meta, reviewId: id }
        const raw = ["actual.mp4", new Blob([revised])] as const
        for (const [body, missing] of [
          [form({ ...input, src: "wrong.mp4" }, raw), "wrong.mp4"],
          [form({ ...input, src: null }, raw), undefined],
          [form(input), undefined],
        ] as const) {
          const response = yield* request("/api/reviews/", { method: "POST", headers: uploadHeaders, body })
          expect(response.status).toBe(422)
          const refusal = Schema.decodeUnknownSync(UploadRefused)(yield* json(response))
          expect(refusal.reason).toBe("missing")
          if (missing !== undefined) expect(refusal.message).toBe(`Missing uploaded file: ${missing}`)
        }
        expect(rows(folder, "SELECT * FROM review_intake ORDER BY review_id, n")).toStrictEqual(intake)
        expect(yield* checkDesk(request, reviewId, ids, bytes)).toStrictEqual(before)
      }
      const sentinel = yield* upload(request, form({ ...textItem, title: "Sentinel" }), "sentinel after refusal")
      expect(yield* next).toMatchObject({ kind: "review", review: { id: sentinel.reviewId } })
      const correction = yield* upload(request, form({ ...meta, reviewId }, ["revised.mp4", new Blob([revised])]), "video correction")
      expect(correction).toMatchObject({ reviewId, round: 2 })
      const allIds = [...ids, sentinel.reviewId]
      const video = yield* checkDesk(request, reviewId, allIds, revised)
      expect(yield* next).toMatchObject({ kind: "review", review: video })
      const oldMedia = yield* request(before.src)
      expect(hash(yield* Effect.promise(() => oldMedia.bytes()))).toBe(hash(bytes))
      return { reviewId, allIds, video, decision }
    }))
    const restarted = yield* start(folder, entry)
    expect(yield* checkDesk(restarted, saved.reviewId, saved.allIds, revised)).toStrictEqual(saved.video)
    const detail = yield* restarted(`/api/decisions/${saved.decision.id}`)
    expect(detail.status).toBe(200)
    expect(yield* json(detail)).toMatchObject({ decision: saved.decision })
  })))

it.live("reports a deliberately corrupted video on both item and complete snapshot reads", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { reviewId, other } = yield* Effect.scoped(Effect.gen(function* () {
      const request = yield* start(folder, entry)
      const other = yield* upload(request, form(textItem), "other item")
      const video = yield* upload(request, form({ ...base, kind: "video", src: "clip.mp4" },
        ["clip.mp4", new Blob(["existing media"])]), "video to corrupt")
      return { reviewId: video.reviewId, other }
    }))
    using db = new Database(join(folder, storage.database))
    db.run("UPDATE review_intake SET content = json_remove(content, '$.src') WHERE review_id = ?", [reviewId])
    const request = yield* start(folder, entry)
    expect((yield* request(`/api/reviews/${other.reviewId}`)).status).toBe(200)
    expect((yield* request(`/api/reviews/${reviewId}`)).status).toBe(500)
    const snapshot = yield* Effect.exit(Effect.scoped(Effect.flatMap(openFrames(request), (next) => next)))
    expect(Exit.isFailure(snapshot)).toBe(true)
  })))
