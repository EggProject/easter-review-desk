import { storage } from "../../../src/settings.ts"
import { join } from "node:path"
import { UploadRefused } from "@easter-review-desk/http-contract/reviews/responses"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Schema } from "effect"
import { Multipart } from "effect/http"
import { SqlClient } from "effect/sql"
import { prepareSave } from "@easter-review-desk/review-operations/review-operations"
import { createTrigger } from "@easter-review-desk/storage/sql-trigger"
import { hash, member, readMedia, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { webIntake } from "./http.ts"
import { base, decide, form, json, upload, uploadHeaders } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { readState } from "./state.ts"
import { inIntakeStore } from "./store.ts"

const video = { ...base, kind: "video" } as const
const saveUpload = (...upload: Parameters<typeof prepareSave>) => Effect.scoped(Effect.flatten(prepareSave(...upload)))
const decodeRefused = Schema.decodeUnknownSync(UploadRefused)
const decodeObserved = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  content: Schema.fromJsonString(Schema.Struct({ src: Schema.String })),
  media: Schema.fromJsonString(Schema.Struct({ files: Schema.Array(Schema.Struct({ path: Schema.String })) })),
})))

// The source and the stored path of one media file, as the intake trigger saw the new round.
const observed = Effect.fnUntraced(function* (reviewId: string, n: number, file: number) {
  const sql = yield* SqlClient.SqlClient
  const rows = decodeObserved(yield* sql`SELECT content, media FROM observed_intake WHERE review_id = ${reviewId} AND n = ${n}`)
  return rows.map(({ content, media }) => ({ src: content.src, path: media.files[file]?.path }))
})

const durableState = Effect.fnUntraced(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem
  const sql = yield* SqlClient.SqlClient
  const media = join(folder, storage.media)
  const files = yield* fs.readDirectory(media, { recursive: true })
  return {
    items: yield* sql`SELECT * FROM review_identity ORDER BY id`,
    rounds: yield* sql`SELECT * FROM review_round ORDER BY review_id, n`,
    intake: yield* sql`SELECT * FROM review_intake ORDER BY review_id, n`,
    decisions: yield* sql`SELECT * FROM review_decision ORDER BY id`,
    media: yield* Effect.forEach(files.sort(), (path) => Effect.gen(function* () {
      const file = join(media, path)
      const info = yield* fs.stat(file)
      return [path, info.type === "File" ? hash(yield* fs.readFile(file)) : info.type]
    })),
  }
})

it.effect("matches raw and archive video names before the first insert and for corrections", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const request = yield* webIntake
    yield* sql`CREATE TABLE observed_intake (review_id TEXT, n INTEGER, content TEXT, media TEXT)`
    yield* createTrigger({
      name: "observe_video",
      event: sql`AFTER INSERT ON review_intake`,
      body: sql`INSERT INTO observed_intake VALUES (NEW.review_id, NEW.n, NEW.content, NEW.media);`,
    })
    const names = ["small-implicit.mp4", "small-explicit.mp4", "limit-implicit.mp4", "limit-explicit.mp4"]
    for (const [index, name] of names.entries()) {
      const bytes = Buffer.alloc(index < 2 ? 31 : 5_000_000, index + 10)
      const meta = index % 2 === 0 ? video : { ...video, src: name }
      const { reviewId, round } = yield* upload(request, form(meta, [name, new Blob([bytes])]), name)
      expect(round).toBe(1)
      const state = yield* readState(reviewId)
      expect(state.src).toBe(name)
      const stored = yield* readMedia(join(folder, storage.media), state.media.files, name)
      expect(hash(stored.bytes)).toBe(hash(bytes))
      expect(yield* observed(reviewId, 1, 0)).toStrictEqual([{ src: name, path: name }])
      if (index >= 2) continue
      const correction = Buffer.alloc(index === 0 ? 32 : 5_000_001, index + 30)
      const src = "recordings/revised.mp4"
      const archive = yield* zipFile(folder, [member("other.mp4", bytes), member(src, correction)])
      expect((yield* upload(request, form({ ...video, reviewId, src }, ["video.zip", archive]), src)).round).toBe(2)
      const revised = yield* readState(reviewId)
      expect(revised.src).toBe(src)
      expect(hash((yield* readMedia(join(folder, storage.media), revised.media.files, src)).bytes)).toBe(hash(correction))
      expect(yield* observed(reviewId, 2, 1)).toStrictEqual([{ src, path: src }])
    }
  })))

it.effect("refuses invalid multipart video sources and preserves the entire decided round", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const raw = ["clip.mp4", new Blob(["recording"])] as const
    const { reviewId } = yield* upload(request, form(video, raw), "original video")
    yield* decide(request, reviewId, "Keep this recording.")
    const before = yield* durableState(folder)
    const one = yield* zipFile(folder, [member("nested/clip.mp4", Buffer.from("archived recording"))])
    const multiple = yield* zipFile(folder, [member("nested/clip.mp4", Buffer.from("clip")), member("other.mp4", Buffer.from("other"))])
    const signatureOnly = new Blob([yield* Effect.promise(() => one.arrayBuffer())])
    const send = (body: FormData) => request("/api/reviews/", { method: "POST", headers: uploadHeaders, body })
    for (const meta of [video, { ...video, reviewId }]) {
      const badSources = [null, 42, true, [], {}, "", " \t", "../clip.mp4", "absent.mp4"]
      for (const src of badSources) {
        const response = yield* send(form({ ...meta, src }, raw))
        expect(response.status, JSON.stringify(src)).toBe(422)
        const refusal = decodeRefused(yield* json(response))
        expect(refusal.reason).toBe("missing")
        if (typeof src === "string" && src.trim().length > 0) expect(refusal.message).toContain(src)
      }
      for (const [body, missing] of [
        [form(meta), undefined],
        [form(meta, ["clip.mp4", raw[1], "extra"]), undefined],
        [form({ ...meta, src: "needed.mp4" }, ["needed.mp4", raw[1], "extra"]), "needed.mp4"],
        [form({ ...meta, src: "needed.mp4" }), "needed.mp4"],
        [form(meta, ["one.zip", one]), undefined],
        [form(meta, ["multiple.zip", multiple]), undefined],
        [form(meta, ["looks-raw.mp4", signatureOnly]), undefined],
        [form({ ...meta, src: "nested/CLIP.mp4" }, ["one.zip", one]), "nested/CLIP.mp4"],
        [form({ ...meta, src: "clip.mp4" }, ["one.zip", one]), "clip.mp4"],
      ] as const) {
        const response = yield* send(body)
        expect(response.status).toBe(422)
        const refusal = decodeRefused(yield* json(response))
        expect(refusal.reason).toBe("missing")
        if (missing !== undefined) expect(refusal.message).toContain(missing)
      }
      for (const body of [
        form(meta, ["clip.mp4", new Blob([new Uint8Array(5_000_001)])]),
        form(meta, raw, ["second.mp4", raw[1], "extra"]),
      ]) {
        const response = yield* send(body)
        expect(response.status).toBe(422)
        expect(decodeRefused(yield* json(response))).toMatchObject({ reason: "zip", message: "The upload must be a ZIP." })
      }
      const malformed = form(meta, raw)
      malformed.set("meta", "{")
      expect((yield* send(malformed)).status).toBe(400)
      expect((yield* send(form({ ...meta, question: 42, src: null }, raw))).status).toBe(400)
      expect(yield* durableState(folder)).toStrictEqual(before)
    }
  })))

it.effect("validates direct saves and corrections through the same file reference rule", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const fromFile = Schema.decodeUnknownSync(Schema.toCodecJson(Multipart.PersistedFileSchema))
    const path = join(folder, "direct.mp4")
    const bytes = Buffer.from("direct upload bytes")
    yield* fs.writeFile(path, bytes)
    const raw = fromFile({ key: "file", name: "direct.mp4", contentType: "video/mp4", path })
    const before = yield* durableState(folder)
    expect(yield* Effect.flip(saveUpload(video, []))).toBeInstanceOf(UploadRefused)
    expect(yield* durableState(folder)).toStrictEqual(before)

    const { reviewId, round } = yield* saveUpload(video, [raw])
    expect(round).toBe(1)
    const first = yield* readState(reviewId)
    expect(first.src).toBe(raw.name)
    expect(hash((yield* readMedia(join(folder, storage.media), first.media.files, raw.name)).bytes)).toBe(hash(bytes))
    const next = { ...video, reviewId }
    const afterFirst = yield* durableState(folder)
    expect(yield* Effect.flip(saveUpload({ ...next, src: "wrong.mp4" }, [raw]))).toMatchObject({
      reason: "missing", message: "Missing uploaded file: wrong.mp4",
    })
    expect(yield* durableState(folder)).toStrictEqual(afterFirst)
    const src = "nested/direct.mp4"
    const revised = Buffer.from("corrected direct bytes")
    const archive = yield* zipFile(folder, [member(src, revised)])
    const zip = fromFile({ key: "file", name: "revised.zip", contentType: archive.type, path: archive.name })
    expect((yield* saveUpload({ ...next, src }, [zip])).round).toBe(2)
    const second = yield* readState(reviewId)
    expect(second.src).toBe(src)
    expect(hash((yield* readMedia(join(folder, storage.media), second.media.files, src)).bytes)).toBe(hash(revised))
  })))
