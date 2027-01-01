import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { storage } from "../../../src/settings.ts"
import { join } from "node:path"
import type { MarkerResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Schema, Struct } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { TestClock } from "effect/testing"
import sharp from "sharp"
import { member, picture, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form, json, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { webMarks } from "./http.ts"
import { changeMark, getCapture, send } from "./requests.ts"
import { asAgent, htmlSample, image, imageBytes, imageSide, region, textItem, textMark } from "./samples.ts"
import { readFixtureState } from "./state.ts"
import { inMarkStore, openMarkStore } from "./store.ts"
import { storedDatabase } from "../../storage/test-store.ts"

const firstRoundMarks = (reviewId: string, agent: ReturnType<typeof asAgent>, own: MarkerResponse) =>
  Effect.gen(function* () {
    const state = yield* readFixtureState(reviewId)
    const original = { ...agent, id: "agent-1-1", n: 1 }
    expect(state.id).toBe(reviewId)
    expect(state.rounds).toHaveLength(1)
    expect(state.rounds[0]?.n).toBe(1)
    expect(state.rounds[0]?.markers).toStrictEqual([original, own])
    expect(state.markers).toStrictEqual([original, own])
    expect(state.comments).toStrictEqual([])
    return state
  })

it.effect("reads both image authors in round 1 with side a, width 390, the exact area and independently cropped PNG bytes", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const source = yield* imageBytes
    const expected = yield* Effect.promise(() => sharp(source)
      .extract({ left: 39, top: 10, width: 117, height: 20 }).png().toBuffer())
    const mark = { ...region, kind: "before-after", author: "user", note: "Keep it inside the frame.",
      sideId: "a", width: 390, color: "red", shape: "rect" } as const
    const agent = asAgent(mark)
    const after = { ...image, path: "after.png" }
    const otherPicture = yield* picture(390, 85)
    const archive = yield* zipFile(folder, [
      member(image.path, source), member(after.path, otherPicture), member("agent-crop.png", expected),
    ])
    const { reviewId } = yield* upload(request, form({
      ...base, kind: mark.kind, sides: [imageSide, { id: "b", label: "After", images: [after] }], markers: [agent],
    }, ["images.zip", archive]), mark.kind)
    const saved = yield* changeMark(request, "POST", `${reviewId}/markers`, mark)
    const fields = Struct.omit(mark, ["kind"])
    expect(saved.picture?.src).toMatch(/^\/api\/media\//)
    expect(saved).toStrictEqual({ ...fields, id: saved.id, n: 2, picture: {
      src: saved.picture?.src, width: 117, height: 20, x: 0, y: 0, w: 1, h: 1,
    } })
    const state = yield* firstRoundMarks(reviewId, agent, saved)
    expect(state.sides?.[0]?.images).toStrictEqual([image])
    expect(yield* getCapture(request, saved)).toStrictEqual(expected)

    const edit = { note: "The revised image note.", color: "green", shape: "ellipse" } as const
    const path = `${reviewId}/markers/${saved.id}`
    const edited = yield* changeMark(request, "PATCH", path, edit)
    expect(edited).toStrictEqual({ ...saved, ...edit })
    yield* firstRoundMarks(reviewId, agent, edited)
    expect(yield* getCapture(request, edited)).toStrictEqual(expected)
    expect(yield* changeMark(request, "DELETE", path)).toStrictEqual(edited)
    const deleted = yield* readFixtureState(reviewId)
    expect(deleted.markers).toStrictEqual([{ ...agent, id: "agent-1-1", n: 1 }])
    if (edited.picture === undefined) throw new Error("Missing image crop")
    expect((yield* request(edited.picture.src)).status).toBe(404)
    const agentCrop = deleted.media.files.find(({ path }) => path === "agent-crop.png")
    if (agentCrop === undefined) throw new Error("Missing uploaded crop fixture")
    const fs = yield* FileSystem.FileSystem
    expect(Buffer.from(yield* fs.readFile(join(folder, storage.media, agentCrop.name)))).toStrictEqual(expected)
  })))

it.effect("reads both text authors in round 1 with before, Kosár and the exact passage offsets", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const agent = asAgent(textMark)
    const { reviewId } = yield* upload(request, form({ ...textItem, markers: [agent] }), "text")
    const path = `${reviewId}/markers`
    const saved = yield* changeMark(request, "POST", path, textMark)
    const fields = Struct.omit(textMark, ["kind"])
    expect(saved).toStrictEqual({ ...fields, id: saved.id, n: 2 })
    yield* firstRoundMarks(reviewId, agent, saved)
    const updated = yield* changeMark(request, "PATCH", `${path}/${saved.id}`, {
      note: "Reword the text.", color: "red", shape: "ellipse",
    })
    expect(updated).toStrictEqual({ ...saved, note: "Reword the text." })
    yield* firstRoundMarks(reviewId, agent, updated)
  })))

it.effect("reads both video authors in round 1 at 2 seconds and allows appearance edits on a drawn frame", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const mark = { ...region, kind: "video", time: 2, author: "user", note: "Watch the button at two seconds." } as const
    const agent = asAgent({ ...mark, x: 0, y: 0, w: 0, h: 0 })
    const src = "cart.mp4"
    const { reviewId } = yield* upload(request, form(
      { ...base, kind: mark.kind, src, markers: [agent] },
      [src, new Blob(["recording fixture"], { type: "video/mp4" })],
    ), "video")
    const path = `${reviewId}/markers`
    const saved = yield* changeMark(request, "POST", path, mark)
    const fields = Struct.omit(mark, ["kind"])
    expect(saved).toStrictEqual({ ...fields, id: saved.id, n: 2 })
    yield* firstRoundMarks(reviewId, agent, saved)
    const edit = { note: "Review this frame again.", color: "green", shape: "ellipse" } as const
    const updated = yield* changeMark(request, "PATCH", `${path}/${saved.id}`, edit)
    expect(updated).toStrictEqual({ ...saved, ...edit })
    yield* firstRoundMarks(reviewId, agent, updated)
  })))

it.effect("reads both HTML authors in round 1 with the exact selector, width, region, archive page and original selection bytes", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { meta, agent, mark, file, capture, originalCapture } = yield* htmlSample(folder)
    const { reviewId } = yield* upload(request, form(meta, ["cart.zip", file]), "HTML")
    const saved = yield* changeMark(request, "POST", `${reviewId}/markers`, mark)
    const fields = Struct.omit(mark, ["kind"])
    expect(saved.picture?.src).toMatch(/^\/api\/media\//)
    expect(saved).toStrictEqual({
      ...fields, id: saved.id, n: 2,
      picture: { ...mark.picture, src: saved.picture?.src },
    })
    const state = yield* firstRoundMarks(reviewId, agent, saved)
    expect(state.media.files.map(({ path }) => path)).toContain(mark.htmlPage)
    expect(Buffer.from(state.markers[0]?.picture?.src.split(",")[1] ?? "", "base64")).toStrictEqual(originalCapture)
    expect(yield* getCapture(request, saved)).toStrictEqual(capture)

    const path = `${reviewId}/markers/${saved.id}`
    const note = "The original selection is still visible."
    const edited = yield* changeMark(request, "PATCH", path, { note, color: "purple", shape: "ellipse" })
    expect(edited).toStrictEqual({ ...saved, note, color: "purple" })
    yield* firstRoundMarks(reviewId, agent, edited)
    expect(yield* getCapture(request, edited)).toStrictEqual(capture)
    yield* changeMark(request, "DELETE", path)
    const remaining = yield* readFixtureState(reviewId)
    expect(remaining.markers).toStrictEqual([{ ...agent, id: "agent-1-1", n: 1 }])
    if (edited.picture === undefined) throw new Error("Missing selection capture")
    expect((yield* request(edited.picture.src)).status).toBe(404)
  })))

it.effect("runs the prerequisite and mark migrations in order on an empty disk store and records the exact mark row", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const saved = yield* openMarkStore(folder, saveFirstMark(folder), migrations.slice(0, 4))
    expect(yield* openMarkStore(folder, readFixtureState(saved.id))).toStrictEqual(saved)
  }))

const saveFirstMark = (folder: string) => Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const fs = yield* FileSystem.FileSystem
  const database = storedDatabase(folder)
  expect((yield* fs.stat(database.path)).type).toBe(database.type)
  expect(yield* sql`SELECT name FROM effect_sql_migrations ORDER BY migration_id`).toStrictEqual([
    { name: "review" }, { name: "lifecycle" }, { name: "intake" }, { name: "marks" },
  ])
  yield* migrate(migrations)
  expect(yield* sql`SELECT id FROM review_identity`).toStrictEqual([])
  expect(yield* sql`SELECT id FROM review_mark`).toStrictEqual([])
  const request = yield* webMarks(folder)
  const { reviewId } = yield* upload(request, form(textItem), "original text")
  const { id } = yield* changeMark(request, "POST", `${reviewId}/markers`, textMark)
  const stored = Struct.omit(textMark, ["kind", "author"])
  const decode = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
    id: Schema.String, review_id: Schema.String, round: Schema.Int, n: Schema.Int,
    marker: Schema.fromJsonString(Schema.Unknown), capture: Schema.NullOr(Schema.String),
  })))
  expect(decode(yield* sql`SELECT id, review_id, round, n, marker, capture FROM review_mark`)).toStrictEqual([{
    id, review_id: reviewId, round: 1, n: 1, capture: null,
    marker: stored,
  }])
  const response = yield* request(`/fixture/state/${reviewId}`)
  expect(response.status).toBe(200)
  expect(yield* json(response)).toMatchObject({
    id: reviewId, n: 1, markers: [{ ...stored, id, n: 1, author: "user" }],
    rounds: [{ n: 1, markers: [{ ...stored, id, n: 1, author: "user" }] }],
  })
  return yield* readFixtureState(reviewId)
})

it.effect("records the note-only comment exactly without adding a mark or a round", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    yield* TestClock.setTime(Date.UTC(2026, 0, 3))
    const request = yield* webMarks(folder)
    const { reviewId } = yield* upload(request, form(textItem), "note-only text")
    const text = "Miért került lejjebb?"
    const response = yield* send(request, `${reviewId}/comments`, "POST", { author: "user", text })
    expect(response.status).toBe(200)
    const comment = { id: `c-${reviewId}-1`, author: "user", text, at: "2026-01-03T00:00:00.000Z" }
    expect(yield* json(response)).toStrictEqual(comment)
    const state = yield* readFixtureState(reviewId)
    expect(state.comments).toStrictEqual([comment])
    expect(state.markers).toStrictEqual([])
    expect(state.rounds).toHaveLength(1)
    expect(state.rounds[0]?.markers).toStrictEqual([])
  })))
