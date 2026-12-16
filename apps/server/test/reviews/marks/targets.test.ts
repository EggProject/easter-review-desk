import type { SaveMarkRequest, UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { MarkerResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { expect, it } from "@effect/vitest"
import { Effect, Schema, Struct } from "effect"
import { SqlClient } from "effect/sql"
import sharp from "sharp"
import { hasMarkNumber } from "../../../src/reviews/marks/rows.ts"
import { member, zipFile } from "../intake/assets.ts"
import { base, form, json, upload } from "../intake/requests.ts"
import { webMarks } from "./http.ts"
import { changeMark, getCapture, send } from "./requests.ts"
import { asAgent, htmlBundle, htmlMarkup, htmlSample, image, imageBytes, imageSide, region, textItem, textMark } from "./samples.ts"
import { readFixtureState } from "./state.ts"
import { inMarkStore } from "./store.ts"

const options = [
  { id: "first", label: "First", description: "", recommended: false },
  { id: "second", label: "Second", description: "", recommended: true },
] as const

it.effect("targets the second HTML option when both archived pages contain the same selector", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { mark, capture } = yield* htmlSample(folder)
    const variants = options.map((option) => ({
      ...option,
      bundle: { ...htmlBundle, states: [{ folder: option.id, entry: "cart.html", label: option.label }] as const },
    }))
    const location = Struct.omit(mark, ["kind", "sideId"])
    const input = { ...location, kind: "variants", optionId: "second", htmlPage: "second/cart.html",
      note: "This mark is only for the second option." } as const
    const archive = yield* zipFile(folder, variants.map(({ id }) => member(`${id}/cart.html`, htmlMarkup)))
    const { reviewId } = yield* upload(request,
      form({ ...base, kind: input.kind, options: variants }, ["options.zip", archive]), "two HTML options")
    const saved = yield* changeMark(request, "POST", `${reviewId}/markers`, input)
    const sql = yield* SqlClient.SqlClient
    const decode = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
      optionId: Schema.String, note: Schema.String, page: Schema.String,
    })))
    const rows = decode(yield* sql`
      SELECT json_extract(marker, '$.optionId') AS optionId,
        json_extract(marker, '$.note') AS note, json_extract(marker, '$.htmlPage') AS page
      FROM review_mark WHERE review_id = ${reviewId}
    `)
    expect(rows).toStrictEqual([{ optionId: "second", note: input.note, page: input.htmlPage }])
    const response = yield* request(`/fixture/state/${reviewId}`)
    expect(response.status).toBe(200)
    const state = Schema.decodeUnknownSync(Schema.Struct({
      markers: Schema.Array(MarkerResponse),
    }))(yield* json(response))
    expect(state.markers).toStrictEqual([saved])
    expect(saved).toMatchObject({ optionId: "second", note: input.note, htmlPage: input.htmlPage, anchor: mark.anchor })
    expect(state.markers.filter(({ optionId }) => optionId === "first")).toHaveLength(0)
    expect(yield* getCapture(request, saved)).toStrictEqual(capture)
  })))

it.effect("requires a picture and trims the decision-maker note on an HTML option", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const { mark, file } = yield* htmlSample(folder)
    const option = { ...options[0], bundle: htmlBundle }
    const { reviewId } = yield* upload(request,
      form({ ...base, kind: "variants", options: [option] }, ["options.zip", file]), "HTML option")
    const input = {
      ...Struct.omit(mark, ["kind", "sideId", "htmlPage"]), kind: "variants", optionId: option.id, note: " x ",
    } as const
    const path = `${reviewId}/markers`
    const refused = yield* send(request, path, "POST", Struct.omit(input, ["picture"]))
    expect(refused.status).toBe(409)
    expect(yield* json(refused)).toStrictEqual({ _tag: "Refused", reason: "kind" })
    yield* changeMark(request, "POST", path, input)
    expect((yield* readFixtureState(reviewId)).markers.map(({ note }) => note)).toStrictEqual(["x"])
  })))

const source = { ...base, markers: [] }
const own = { ...region, author: "user", note: "Crop this picture." } as const
const pictures = [
  [{ ...source, kind: "single", sides: [imageSide] }, { ...own, kind: "single", sideId: "a", width: 390 }],
  [{ ...source, kind: "batch", frames: [{ id: "cart", page: "Cart", image }] },
    { ...own, kind: "batch", frameId: "cart" }],
  [{ ...source, kind: "variants", options: [{ ...options[1], image }] },
    { ...own, kind: "variants", optionId: "second" }],
] as const satisfies readonly (readonly [UploadMeta, SaveMarkRequest])[]

it.effect.each(pictures.map(([meta, mark]) => ({ kind: mark.kind, meta, mark })))(
  "crops the stored $kind image using its exact target", ({ meta, mark }) =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const bytes = yield* imageBytes
    const { reviewId } = yield* upload(request, form(meta, [image.path, new Blob([bytes], { type: "image/png" })]), mark.kind)
    const saved = yield* changeMark(request, "POST", `${reviewId}/markers`, mark)
    const fields = Struct.omit(mark, ["kind"])
    expect(saved, mark.kind).toMatchObject(fields)
    expect((yield* readFixtureState(reviewId)).markers, mark.kind).toStrictEqual([saved])
    const expected = yield* Effect.promise(() => sharp(bytes)
      .extract({ left: 39, top: 10, width: 117, height: 20 }).png().toBuffer())
    expect(yield* getCapture(request, saved), mark.kind).toStrictEqual(expected)
  })))

it.effect("keeps an archived round's marks and numbers concurrent own marks on the current round", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const agent = asAgent(textMark)
    const { reviewId } = yield* upload(request, form({ ...textItem, markers: [agent] }), "first text round")
    const path = `${reviewId}/markers`
    const original = yield* changeMark(request, "POST", path, textMark)
    const decision = yield* send(request, `${reviewId}/decisions`, "POST", { outcome: "accepted", note: "" })
    expect(decision.status).toBe(200)
    const next = yield* upload(request, form({ ...textItem, reviewId }), "second text round")
    expect(next.round).toBe(2)
    const [left, right] = yield* Effect.all([
      changeMark(request, "POST", path, { ...textMark, note: "One." }),
      changeMark(request, "POST", path, { ...textMark, note: "Two." }),
    ], { concurrency: "unbounded" })
    const current = [left, right].sort((a, b) => a.n - b.n)
    expect(current.map(({ n }) => n)).toStrictEqual([3, 4])
    const state = yield* readFixtureState(reviewId)
    expect(state.rounds.map(({ n, markers }) => ({ n, markers }))).toStrictEqual([
      { n: 1, markers: [{ ...agent, id: "agent-1-1", n: 1 }, original] },
      { n: 2, markers: current },
    ])
    expect(state.markers).toStrictEqual(current)
  })))

it.effect("uses actual uploaded numbers and assigns the owner one more than the highest", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const markers = [3, 7, 5].map((n) => asAgent(textMark, n))
    const { reviewId } = yield* upload(request, form({ ...textItem, markers }), "sparse marker numbers")
    expect(yield* hasMarkNumber(reviewId, 7)).toBe(true)
    expect(yield* hasMarkNumber(reviewId, 1)).toBe(false)
    const saved = yield* changeMark(request, "POST", `${reviewId}/markers`, textMark)
    expect(saved.n).toBe(8)
    expect((yield* readFixtureState(reviewId)).markers).toStrictEqual([
      ...markers.map((marker) => ({ ...marker, id: `agent-1-${String(marker.n)}` })), saved,
    ])
  })))

it.effect("preserves the published numbers of rounds saved before marker numbers were stored", () =>
  inMarkStore((folder) => Effect.gen(function* () {
    const request = yield* webMarks(folder)
    const marker = asAgent(textMark, 7)
    const { reviewId } = yield* upload(request, form({ ...textItem, markers: [marker] }), "legacy round fixture")
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE review_intake SET content = json_remove(content, '$.markers[0].n') WHERE review_id = ${reviewId}`
    expect((yield* readFixtureState(reviewId)).markers).toStrictEqual([{ ...marker, id: "agent-1-1", n: 1 }])
    expect(yield* hasMarkNumber(reviewId, 1)).toBe(true)
    expect((yield* changeMark(request, "POST", `${reviewId}/markers`, textMark)).n).toBe(2)
  })))
