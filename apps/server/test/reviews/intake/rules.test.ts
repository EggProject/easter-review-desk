import { storage } from "../../../src/settings.ts"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { UploadRefused } from "@easter-review-desk/http-contract/reviews/responses"
import { Effect, FileSystem, Schema } from "effect"
import { SqlClient } from "effect/sql"
import sharp from "sharp"
import { hash, member, picture, readMedia, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { webIntake } from "./http.ts"
import { base, form, json, upload, uploadHeaders } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { readState } from "./state.ts"
import { inIntakeStore } from "./store.ts"

// Compare the entire payload natively instead of enumerating millions of numeric keys.
expect.addEqualityTesters([(actual: unknown, expected: unknown) =>
  actual instanceof Uint8Array && Buffer.isBuffer(expected)
    ? expected.equals(actual)
    : undefined,
])

const video = { ...base, kind: "video", src: "card.mp4" } as const
const single = { ...base, kind: "single", sides: [{
  id: "a", label: "Card", images: [{ path: "card.png", width: 390, commit: "c1" }],
}] } as const

const counts = Effect.fnUntraced(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem
  const sql = yield* SqlClient.SqlClient
  return {
    items: (yield* sql`SELECT id FROM review_identity`).length,
    rounds: (yield* sql`SELECT n FROM review_round`).length,
    media: (yield* fs.readDirectory(join(folder, storage.media))).length,
  }
})

const refused = Effect.fnUntraced(function* (response: Response) {
  const result = yield* json(response)
  expect(response.status, JSON.stringify(result)).toBe(422)
  return Schema.decodeUnknownSync(UploadRefused)(result)
})

it.effect.each([4_999_999, 5_000_000])("accepts %i raw bytes and refuses 5,000,001, multiple files and HTML without a ZIP", (size) =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const exact = new Uint8Array(size).fill(42)
    const { reviewId } = yield* upload(request, form(video, ["card.mp4", new Blob([exact])]), "raw byte limit")
    const stored = yield* readState(reviewId)
    expect(yield* readMedia(join(folder, storage.media), stored.media.files, "card.mp4")).toMatchObject({ bytes: Buffer.from(exact), hash: hash(exact) })
    const html = { ...base, kind: "html", html: { flavor: "mockup", states: [
      { folder: "card", entry: "index.html", label: "Card" },
    ], widths: [390] } }
    const raw = new Blob(["bytes"])
    const option = { id: "card", label: "Card", description: "Show card.", recommended: true }
    const prototype = { ...html.html, flavor: "prototype" }
    const invalid = [
      ["oversized raw file", form(video, ["card.mp4", new Blob([new Uint8Array(5_000_001)])])],
      ["two files under file", form(video, ["card.mp4", raw], ["extra.mp4", raw])],
      ["two distinct file fields", form(video, ["card.mp4", raw], ["extra.mp4", raw, "extra"])],
      ["raw HTML", form(html, ["index.html", new Blob(["<p>Card</p>"], { type: "text/html" })])],
      ["absent HTML ZIP", form(html)],
      ["raw prototype", form({ ...html, html: prototype }, ["index.html", raw])],
      ...[html.html, prototype].map((bundle) => [
        bundle.flavor, form({ ...base, kind: "variants", options: [{ ...option, bundle }] }, ["index.html", raw]),
      ] as const),
      ...["single", "before-after", "spec-vs-result", "reference-vs-ours", "variants", "batch", "html", "text"].map((kind) => [
        kind, form({ ...base, kind }, ["card.png", raw], ["extra.png", raw]),
      ] as const),
    ] as const
    for (const [label, body] of invalid) {
      const error = yield* refused(yield* request("/api/reviews/", { method: "POST", headers: uploadHeaders, body }))
      expect(error, label).toMatchObject({ reason: "zip", message: "The upload must be a ZIP." })
      expect(yield* counts(folder), label).toStrictEqual({ items: 1, rounds: 1, media: 1 })
    }
  })))

it.effect("names a bad archive before missing media, returns 404 for an unknown review and rejects a wrong question type", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const bytes = yield* picture(390, 11)
    const archive = yield* zipFile(folder, [member("other.png", bytes)])
    const goodArchive = yield* zipFile(folder, [member("card.png", bytes)])
    const brokenArchive = yield* zipFile(folder, [{ ...member("other.png", bytes), checksum: 0 }])
    const send = (body: FormData) => request("/api/reviews/", { method: "POST", headers: uploadHeaders, body })
    const damaged = yield* refused(yield* send(form(single, ["upload.zip", brokenArchive])))
    expect(damaged.reason).toBe("archive")
    expect(damaged.message).toBe("other.png: damaged-archive: CRC-32 mismatch")
    expect(yield* refused(yield* send(form(single, ["upload.zip", archive])))).toMatchObject({
      reason: "missing", message: "Missing uploaded file: card.png",
    })
    expect((yield* send(form({ ...single, reviewId: "unknown" }, ["upload.zip", goodArchive]))).status).toBe(404)
    expect((yield* send(form({ ...single, question: ["Wrong"] }, ["upload.zip", goodArchive]))).status).toBe(400)
    expect(yield* counts(folder)).toStrictEqual({ items: 0, rounds: 0, media: 0 })

    const { reviewId } = yield* upload(request, form(single, ["upload.zip", goodArchive]), "first round")
    const before = yield* readState(reviewId)
    const correction = { ...single, reviewId, summary: "Use the corrected card." }
    expect(yield* refused(yield* send(form(correction, ["upload.zip", archive])))).toMatchObject({ reason: "missing" })
    expect((yield* send(form({ ...correction, question: 42 }, ["upload.zip", goodArchive]))).status).toBe(400)
    expect(yield* readState(reviewId)).toStrictEqual(before)
    expect(yield* counts(folder)).toStrictEqual({ items: 1, rounds: 1, media: 1 })
  })))

it.effect("commits an oriented 400-pixel picture with the exact 320 label warning and emits no warning when equal", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const path = "rotated.jpg"
    const bytes = yield* Effect.promise(() => sharp({
      create: { width: 24, height: 400, channels: 3, background: "blue" },
    }).jpeg().withMetadata({ orientation: 6 }).toBuffer())
    const blob = new Blob([bytes], { type: "image/jpeg" })
    for (const width of [320, 400]) {
      const meta = { ...single, sides: [{ ...single.sides[0], images: [{ path, width, commit: "c2" }] }] }
      const result = yield* upload(request, form(meta, [path, blob]), `label ${String(width)}`)
      expect(result.warnings).toStrictEqual(width === 320 ? ["320-nak jelölve, 400 képpontnak mérve"] : [])
      const state = yield* readState(result.reviewId)
      expect(state.media.pictures).toStrictEqual([{ path, measuredWidth: 400, height: 24 }])
      expect(yield* readMedia(join(folder, storage.media), state.media.files, path)).toMatchObject({ bytes, hash: hash(bytes) })
    }
  })))

it.effect("rejects a variant option with zero or two media without saving rows or files", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const sql = yield* SqlClient.SqlClient
    const image = single.sides[0].images[0]
    const archive = yield* zipFile(folder, [
      member(image.path, yield* picture(image.width, 11)),
      member("option/index.html", Buffer.from("<p>Card</p>")),
    ])
    const option = { id: "keep", label: "Keep it", description: "Keep the original button.", recommended: false }
    const bundle = {
      flavor: "mockup", widths: [390], states: [{ folder: "option", entry: "index.html", label: "Card" }],
    } as const
    for (const invalid of [option, { ...option, image, bundle }]) {
      const meta = { ...base, kind: "variants", options: [{ ...option, id: "valid", image }, invalid] }
      const response = yield* request("/api/reviews/", {
        method: "POST", headers: uploadHeaders, body: form(meta, ["options.zip", archive]),
      })
      expect(response.status).toBe(400)
      expect(yield* counts(folder)).toStrictEqual({ items: 0, rounds: 0, media: 0 })
      expect(yield* sql`SELECT n FROM review_intake`).toStrictEqual([])
    }
  })))

it.effect("rejects absent, invalid and duplicate marker numbers without saving a new item or round", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const sql = yield* SqlClient.SqlClient
    const file = [single.sides[0].images[0].path, new Blob([yield* picture(390, 11)])] as const
    const marker = { author: "agent", sideId: "a", width: 390, note: "Check the card.", x: 0, y: 0, w: 1, h: 1 }
    const first = yield* upload(request, form({ ...single, markers: [{ ...marker, n: 1 }] }, file), "first round")
    const before = yield* readState(first.reviewId)
    for (const reviewId of [undefined, first.reviewId]) {
      for (const numbers of [[undefined], [0], [-1], [1.5], ["7"], [null], [7, 7]]) {
        const markers = numbers.map((n) => ({ ...marker, n }))
        const response = yield* request("/api/reviews/", {
          method: "POST", headers: uploadHeaders, body: form({ ...single, reviewId, markers }, file),
        })
        expect(response.status, JSON.stringify(numbers)).toBe(400)
        expect(yield* counts(folder)).toStrictEqual({ items: 1, rounds: 1, media: 1 })
        expect(yield* sql`SELECT n FROM review_intake`).toStrictEqual([{ n: 1 }])
        expect(yield* readState(first.reviewId)).toStrictEqual(before)
      }
    }
  })))

it.effect("preserves old screenshot bytes and the exact multi-clause question with a later code commit and no freshness warning", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const bytes = yield* picture(390, 11)
    const later = yield* picture(390, 29)
    const archive = yield* zipFile(folder, [member("card.png", bytes), member("new/card.png", later)])
    const question = "Az ár lent van, a kép korábbi commitból készült. Elfogadod?"
    const sides = [
      { id: "a", label: "Earlier screenshot", images: [{ path: "card.png", width: 390, commit: "earlier-code" }] },
      { id: "b", label: "Later code", images: [{ path: "new/card.png", width: 390, commit: "later-code" }] },
    ] as const
    const answer = yield* upload(request, form({ ...base, question, kind: "before-after", sides }, ["card.zip", archive]), "old screenshot")
    expect(answer.warnings).toStrictEqual([])
    const state = yield* readState(answer.reviewId)
    expect(state.question).toBe(question)
    expect(state.sides).toStrictEqual(sides)
    expect(yield* readMedia(join(folder, storage.media), state.media.files, "card.png")).toMatchObject({ bytes, hash: hash(bytes) })
  })))
