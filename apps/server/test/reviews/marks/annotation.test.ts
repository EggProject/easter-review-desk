import { storage } from "../../../src/config.ts"
import { join } from "node:path"
import { AnnotationResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Schema, Struct } from "effect"
import { HttpApiError } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { saveAnnotation } from "../../../src/reviews/marks/annotation.ts"
import { member, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form, json, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { webMarks } from "./http.ts"
import { changeMark, getCapture, send } from "./requests.ts"
import { asAgent, htmlBundle, htmlMarkup, image, imageBytes, imageSide, region, textItem, textMark } from "./samples.ts"
import { readFixtureState } from "./state.ts"
import { inMarkStore } from "./store.ts"
import { createTrigger } from "../../../src/storage/sql/trigger.ts"

const imageMark = { ...region, kind: "single", sideId: "a", width: 390, n: 4, note: " Itt nézd. " } as const
const text = { ...Struct.omit(textMark, ["author", "x", "y", "w", "h"]), n: 4 }
const video = { kind: "video", n: 1, note: "Inspect this frame.", time: 2 } as const
const decode = Schema.decodeUnknownSync(AnnotationResponse)

const videoForm = () => {
  const src = "card.mp4"
  return form({ ...base, kind: "video", src }, [src, new Blob(["recording fixture"], { type: "video/mp4" })])
}

const imageReview = Effect.fnUntraced(function* (request: Effect.Success<ReturnType<typeof webMarks>>) {
  const picture = new Blob([yield* imageBytes], { type: "image/png" })
  return yield* upload(request, form({ ...base, kind: "single", sides: [imageSide] }, [image.path, picture]), "image review")
})

const stored = Effect.fnUntraced(function* (folder: string, reviewId: string) {
  const fs = yield* FileSystem.FileSystem
  const files = (yield* fs.readDirectory(join(folder, storage.media), { recursive: true })).sort()
  return { state: yield* readFixtureState(reviewId), files }
})

it.effect.each([
  { mark: { ...imageMark, n: 0 }, field: "n" },
  { mark: { ...imageMark, n: Number.MAX_SAFE_INTEGER }, field: "n" },
  { mark: Struct.omit(imageMark, ["x", "y", "w", "h"]), field: "x" },
])("returns 400 naming $field before saving an invalid annotation", ({ mark, field }) =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* imageReview(request)
    const before = yield* stored(folder, reviewId)
    const response = yield* send(request, `${reviewId}/annotation`, "POST", { round, marks: [mark] })
    expect(response.status).toBe(400)
    const problem = Schema.decodeUnknownSync(HttpApiError.BadRequestProblem)(yield* json(response))
    expect(problem.detail).toContain(`["marks"][0]["${field}"]`)
    expect(yield* stored(folder, reviewId)).toStrictEqual(before)
  })))

it.effect.each([
  { kind: "text", mark: text, fixture: () => form(textItem) },
  { kind: "video", mark: video, fixture: videoForm },
])("refuses a region on an agent $kind mark without saving the annotation", ({ kind, mark, fixture }) =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* upload(request, fixture(), `${kind} review`)
    const before = yield* stored(folder, reviewId)
    const response = yield* send(request, `${reviewId}/annotation`, "POST", {
      round, marks: [{ ...mark, ...region }], comment: "This must not be saved.",
    })
    expect(response.status).toBe(400)
    const problem = Schema.decodeUnknownSync(HttpApiError.BadRequestProblem)(yield* json(response))
    expect(problem.detail).toContain('["marks"][0]["x"]')
    expect(problem.detail).toContain(`A ${kind} mark has no region field`)
    expect(yield* stored(folder, reviewId)).toStrictEqual(before)
  })))

it.effect("saves the next decision-maker mark after the largest agent number", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* upload(request, form(textItem), "text review")
    const n = Number.MAX_SAFE_INTEGER - 1
    const response = yield* send(request, `${reviewId}/annotation`, "POST", {
      round, marks: [{ ...text, n }],
    })
    expect(response.status).toBe(200)
    const agent = decode(yield* json(response)).marks[0]
    expect(agent).toMatchObject({ n, author: "agent", x: 0, y: 0, w: 0, h: 0 })
    const saved = yield* changeMark(request, "POST", `${reviewId}/markers`, textMark)
    expect(saved).toMatchObject({ n: Number.MAX_SAFE_INTEGER, author: "user" })
    expect((yield* readFixtureState(reviewId)).markers).toStrictEqual([agent, saved])
  })))

it.effect("stores an agent video timestamp with a zero region", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* upload(request, videoForm(), "video review")
    const response = yield* send(request, `${reviewId}/annotation`, "POST", {
      round, marks: [video],
    })
    expect(response.status).toBe(200)
    const { marks } = decode(yield* json(response))
    expect(marks[0]).toMatchObject({ n: 1, time: 2, x: 0, y: 0, w: 0, h: 0 })
    expect((yield* readFixtureState(reviewId)).markers).toStrictEqual(marks)
  })))

it.effect("saves two crops with the submitted numbers and exact note, alongside the agent comment", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* imageReview(request)
    const comment = "Check both locations."
    const response = yield* send(request, `${reviewId}/annotation`, "POST", {
      round, marks: [imageMark, { ...imageMark, n: 7 }], comment,
    })
    expect(response.status).toBe(200)
    const saved = decode(yield* json(response))
    expect(saved.marks.map(({ n, note }) => ({ n, note }))).toStrictEqual([
      { n: 4, note: " Itt nézd. " }, { n: 7, note: " Itt nézd. " },
    ])
    for (const mark of saved.marks) {
      expect(mark.author).toBe("agent")
      expect(yield* getCapture(request, mark)).not.toHaveLength(0)
    }
    expect(saved.comment).toMatchObject({ author: "agent", text: comment })
    const state = yield* readFixtureState(reviewId)
    expect(state.markers).toStrictEqual(saved.marks)
    expect(state.comments).toStrictEqual([saved.comment])
  })))

it.effect.each([
  { label: "a repeated number", second: imageMark, reason: "number" },
  { label: "a region outside the image", second: { ...imageMark, n: 5, x: 0.8, w: 0.5 }, reason: "kind" },
  { label: "a whitespace-only note", second: { ...imageMark, n: 5, note: " \t" }, reason: "note" },
])("rolls back the first mark and its crop after $label", ({ second, reason }) =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* imageReview(request)
    const before = yield* stored(folder, reviewId)
    const result = yield* send(request, `${reviewId}/annotation`, "POST", {
      round, marks: [imageMark, second], comment: "This must roll back.",
    })
    expect(result.status).toBe(409)
    expect(yield* json(result)).toStrictEqual({ _tag: "Refused", reason })
    expect(yield* stored(folder, reviewId)).toStrictEqual(before)
  })))

it.effect("refuses numbers already assigned to an uploaded mark or to a saved mark in an older round", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId } = yield* upload(request, form({ ...textItem, markers: [asAgent(textMark)] }), "initial review")
    const previous = yield* changeMark(request, "POST", `${reviewId}/markers`, textMark)
    expect(previous.n).toBe(2)
    expect((yield* send(request, `${reviewId}/decisions`, "POST", { outcome: "accepted", note: "" })).status).toBe(200)
    const { round } = yield* upload(request, form({ ...textItem, reviewId }), "next round")
    const before = yield* readFixtureState(reviewId)
    for (const n of [1, previous.n]) {
      const response = yield* send(request, `${reviewId}/annotation`, "POST", { round, marks: [{ ...text, n }] })
      expect(response.status).toBe(409)
      expect(yield* json(response)).toStrictEqual({ _tag: "Refused", reason: "number" })
      expect(yield* readFixtureState(reviewId)).toStrictEqual(before)
    }
  })))

it.effect("removes the crop and mark when the database refuses the comment after the mark insert", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* imageReview(request)
    const before = yield* stored(folder, reviewId)
    const sql = yield* SqlClient.SqlClient
    // A refusing trigger is written in each database's own trigger language.
    yield* sql.onDialectOrElse({
      pg: () => Effect.gen(function* () {
        yield* sql`
          CREATE FUNCTION reject_annotation_comment() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF EXISTS (SELECT 1 FROM review_mark WHERE review_id = NEW.review_id AND n = 4) THEN
              RAISE EXCEPTION 'Comment refused after mark insert';
            END IF;
            RETURN NEW;
          END
          $$
        `
        yield* sql`
          CREATE TRIGGER reject_annotation_comment BEFORE INSERT ON review_comment
          FOR EACH ROW EXECUTE FUNCTION reject_annotation_comment()
        `
      }),
      orElse: () => sql`
        CREATE TRIGGER reject_annotation_comment BEFORE INSERT ON review_comment
        WHEN EXISTS (SELECT 1 FROM review_mark WHERE review_id = NEW.review_id AND n = 4)
        BEGIN SELECT RAISE(ABORT, 'Comment refused after mark insert'); END
      `,
    })
    const error = yield* saveAnnotation(reviewId, {
      round, marks: [imageMark], comment: "Refused comment.",
    }).pipe(Effect.flip)
    expect(error._tag).toBe("SqlError")
    if (error._tag === "SqlError") expect(String(error.reason.cause)).toContain("Comment refused after mark insert")
    expect(yield* stored(folder, reviewId)).toStrictEqual(before)
  })))

it.effect("keeps the crop when the database reports an error at commit", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* imageReview(request)
    const before = yield* stored(folder, reviewId)
    const sql = yield* SqlClient.SqlClient
    yield* sql`
      CREATE TABLE deferred_mark_check (
        mark_id TEXT REFERENCES review_mark(id) DEFERRABLE INITIALLY DEFERRED
      )
    `
    yield* createTrigger({
      name: "reject_annotation_at_commit",
      event: sql`AFTER INSERT ON review_mark`,
      body: sql`INSERT INTO deferred_mark_check VALUES ('missing');`,
    })
    const error = yield* saveAnnotation(reviewId, { round, marks: [imageMark] }).pipe(Effect.flip)
    expect(error._tag).toBe("SqlError")
    const violation = sql.onDialectOrElse({ pg: () => "violates foreign key constraint", orElse: () => "FOREIGN KEY constraint failed" })
    if (error._tag === "SqlError") expect(String(error.reason.cause)).toContain(violation)
    const after = yield* stored(folder, reviewId)
    expect(after.state).toStrictEqual(before.state)
    expect(after.files.filter((file) => !before.files.includes(file))).toHaveLength(1)
  })))

it.effect("refuses the stale round without changing either round or adding a comment", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* upload(request, form(textItem), "observed round")
    yield* changeMark(request, "POST", `${reviewId}/markers`, textMark)
    expect((yield* send(request, `${reviewId}/decisions`, "POST", { outcome: "accepted", note: "" })).status).toBe(200)
    const current = yield* upload(request, form({ ...textItem, reviewId }), "current round")
    expect(current.round).toBe(2)
    yield* changeMark(request, "POST", `${reviewId}/markers`, textMark)
    const before = yield* readFixtureState(reviewId)
    const response = yield* send(request, `${reviewId}/annotation`, "POST", { round, marks: [text], comment: "Stale." })
    expect(response.status).toBe(409)
    expect(yield* json(response)).toStrictEqual({ _tag: "Refused", reason: "round" })
    expect(yield* readFixtureState(reviewId)).toStrictEqual(before)
  })))

it.effect.each(["variants", "html"] as const)("saves a whole-element %s mark with no capture or width", (kind) =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const archive = yield* zipFile(folder, htmlBundle.states.map(({ folder, entry }) => member(`${folder}/${entry}`, htmlMarkup)))
    const option = { id: "first", label: "First", description: "", recommended: false, bundle: htmlBundle }
    const meta = kind === "html" ? { ...base, kind, html: htmlBundle } : { ...base, kind, options: [option] }
    const target = kind === "html" ? { sideId: "a" } : { optionId: option.id }
    const { reviewId, round } = yield* upload(request, form(meta, ["bundle.zip", archive]), "HTML bundle")
    const response = yield* send(request, `${reviewId}/annotation`, "POST", {
      round, marks: [{ ...target, kind, n: 4, anchor: { selector: "#row-apron", text: "Kosár" }, note: "Inspect this." }],
    })
    expect(response.status).toBe(200)
    const saved = decode(yield* json(response))
    expect(saved.marks[0]).toMatchObject({ ...target, x: 0, y: 0, w: 1, h: 1, htmlPage: "before/cart.html" })
    expect(saved.marks[0]).not.toHaveProperty("picture")
    expect(saved.marks[0]).not.toHaveProperty("width")
    expect(saved).not.toHaveProperty("comment")
    expect((yield* readFixtureState(reviewId)).markers).toStrictEqual(saved.marks)
  })))

it.effect("allows a comment on a decided review and still refuses marks", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { reviewId, round } = yield* upload(request, form(textItem), "decided review")
    expect((yield* send(request, `${reviewId}/decisions`, "POST", { outcome: "accepted", note: "" })).status).toBe(200)
    const path = `${reviewId}/annotation`
    const refused = yield* send(request, path, "POST", { round, marks: [text], comment: "Refused." })
    expect(refused.status).toBe(409)
    expect(yield* json(refused)).toStrictEqual({ _tag: "Refused", reason: "status" })
    const response = yield* send(request, path, "POST", { round, marks: [], comment: "Follow-up." })
    expect(response.status).toBe(200)
    const saved = decode(yield* json(response))
    expect(saved).toMatchObject({ marks: [], comment: { author: "agent", text: "Follow-up." } })
    expect((yield* readFixtureState(reviewId)).comments).toStrictEqual([saved.comment])
  })))
