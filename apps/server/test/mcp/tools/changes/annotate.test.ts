import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { mcpParseOptions } from "@easter-review-desk/mcp-contract/wire-values"
import { ReviewAnnotateResult } from "@easter-review-desk/mcp-contract/review-annotate"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { member, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { withChangesServer, withHttp } from "./fixture.ts"
import { readSnapshot, uploadAs } from "./seed.ts"
import { uploadHtml, uploadPair, uploadText, uploadVideo } from "./uploads.ts"

const decodeResult = Schema.decodeUnknownSync(ReviewAnnotateResult, mcpParseOptions)
function result(body: unknown) {
  if (typeof body === "object" && body !== null && "isError" in body) throw new Error(JSON.stringify(body))
  return decodeResult(body)
}
const sideMark = {
  n: 7,
  note: " Itt nézd a gombot. ",
  sideId: "a",
  width: 390,
  x: 0,
  y: 0.25,
  w: 1,
  h: 0.5,
  color: "blue",
}

it.live("adds a comment and a numbered image mark to a waiting review on the same round", () =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    yield* uploadPair(request, folder, "review-pair", {
      title: "Kosár gomb", question: "Maradjon a rövidebb felirat?",
    })
    yield* Effect.promise(() => withHttp(address, async (call) => {
      const body = result(await call("review_annotate", {
        review_id: "review-pair", markers: [sideMark], comment: "A felirat rövidebb.",
      }))
      expect(body).toStrictEqual({ content: [
        { type: "text", text: "Jelölés mentve." },
        { type: "text", text: "Megjegyzés mentve." },
      ] })
    }))
    const snapshot = yield* readSnapshot(request, "review-pair")
    expect(snapshot.id).toBe("review-pair")
    expect(snapshot.status).toBe("waiting-user")
    expect(snapshot.rounds.map(({ n }) => n)).toStrictEqual([1])
    expect(snapshot.markers).toHaveLength(1)
    expect(snapshot.markers[0]).toMatchObject({ ...sideMark, author: "agent" })
    expect(snapshot.comments).toHaveLength(1)
    expect(snapshot.comments[0]).toMatchObject({ author: "agent", text: "A felirat rövidebb." })
  })))

it.live("annotates an image mark on side a with the exact area and keeps round 1", () =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    yield* uploadPair(request, folder, "review-mark")
    yield* Effect.promise(() => withHttp(address, async (call) => {
      expect(result(await call("review_annotate", {
        review_id: "review-mark",
        markers: [{ ...sideMark, x: 0.1, y: 0.2, w: 0.3, h: 0.4 }],
      }))).toStrictEqual({ content: [{ type: "text", text: "Jelölés mentve." }] })
    }))
    const snapshot = yield* readSnapshot(request, "review-mark")
    expect(snapshot.id).toBe("review-mark")
    expect(snapshot.comments).toStrictEqual([])
    expect(snapshot.rounds.map(({ n }) => n)).toStrictEqual([1])
    expect(snapshot.markers).toHaveLength(1)
    expect(snapshot.markers[0]).toMatchObject({
      n: sideMark.n, author: "agent", note: sideMark.note, sideId: "a", width: 390,
      x: 0.1, y: 0.2, w: 0.3, h: 0.4, color: "blue",
    })
  })))

it.live("annotates a text mark with the before side and the exact Kosár quote on round 1", () =>
  withChangesServer(({ request, address }) => Effect.gen(function* () {
    yield* uploadText(request, "review-mark", "A Kosár üres. A Kosár gomb látszik.")
    yield* Effect.promise(() => withHttp(address, async (call) => {
      expect(result(await call("review_annotate", {
        review_id: "review-mark",
        markers: [{ n: 2, note: "Röviden.", passage: { side: "before", quote: "Kosár" } }],
      }))).toStrictEqual({ content: [{ type: "text", text: "Jelölés mentve." }] })
    }))
    const snapshot = yield* readSnapshot(request, "review-mark")
    expect(snapshot.id).toBe("review-mark")
    expect(snapshot.comments).toStrictEqual([])
    expect(snapshot.rounds.map(({ n }) => n)).toStrictEqual([1])
    expect(snapshot.markers).toHaveLength(1)
    expect(snapshot.markers[0]).toMatchObject({
      n: 2, author: "agent", note: "Röviden.",
      passage: { side: "before", quote: "Kosár", start: 2, end: 7 },
    })
  })))

it.live("annotates a video mark at 2 seconds on round 1", () =>
  withChangesServer(({ request, address }) => Effect.gen(function* () {
    yield* uploadVideo(request, "review-mark")
    yield* Effect.promise(() => withHttp(address, async (call) => {
      expect(result(await call("review_annotate", {
        review_id: "review-mark",
        markers: [{ n: 3, note: "Itt indul.", time: 2 }],
      }))).toStrictEqual({ content: [{ type: "text", text: "Jelölés mentve." }] })
    }))
    const snapshot = yield* readSnapshot(request, "review-mark")
    expect(snapshot.id).toBe("review-mark")
    expect(snapshot.comments).toStrictEqual([])
    expect(snapshot.rounds.map(({ n }) => n)).toStrictEqual([1])
    expect(snapshot.markers).toHaveLength(1)
    expect(snapshot.markers[0]).toMatchObject({ n: 3, author: "agent", note: "Itt indul.", time: 2 })
  })))

const htmlRegion = { x: 0, y: 0.25, w: 1, h: 0.5 }
const htmlRegions = [
  { area: "the supplied region", region: htmlRegion, expectedRegion: htmlRegion },
  { area: "the whole element", region: {}, expectedRegion: { x: 0, y: 0, w: 1, h: 1 } },
]

it.live.each(htmlRegions)("annotates an HTML state at width 390 on $area", ({ region, expectedRegion }) =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    yield* uploadHtml(request, folder, "review-mark")
    yield* Effect.promise(() => withHttp(address, async (call) => {
      expect(result(await call("review_annotate", {
        review_id: "review-mark",
        markers: [{
          n: 4, note: "Itt nézd a gombot.", sideId: "a", width: 390,
          anchor: { selector: "#row-apron" }, color: "purple", ...region,
        }],
      }))).toStrictEqual({ content: [{ type: "text", text: "Jelölés mentve." }] })
    }))
    const snapshot = yield* readSnapshot(request, "review-mark")
    expect(snapshot.id).toBe("review-mark")
    expect(snapshot.comments).toStrictEqual([])
    expect(snapshot.rounds.map(({ n }) => n)).toStrictEqual([1])
    expect(snapshot.markers).toHaveLength(1)
    expect(snapshot.markers[0]).toMatchObject({
      n: 4, author: "agent", note: "Itt nézd a gombot.", sideId: "a", width: 390,
      anchor: { selector: "#row-apron", text: "" }, color: "purple", ...expectedRegion,
    })
    expect(snapshot.markers[0]).not.toHaveProperty("picture")
  })))

it.live("persists only the agent comment on the original text round", () =>
  withChangesServer(({ address, request }) => Effect.gen(function* () {
    const id = "r-round"
    const text = " Miért került lejjebb? "
    yield* uploadText(request, id)
    const original = yield* readSnapshot(request, id)
    expect(original.rounds.map(({ n }) => n)).toStrictEqual([1])
    expect(original.comments).toStrictEqual([])
    yield* Effect.promise(() => withHttp(address, async (call) => {
      const reply = await call("review_annotate", { review_id: id, comment: text })
      expect(result(reply)).toStrictEqual({ content: [{ type: "text", text: "Megjegyzés mentve." }] })
    }))
    const saved = yield* readSnapshot(request, id)
    expect(saved.id).toBe(id)
    expect(saved.rounds).toStrictEqual(original.rounds)
    expect(saved.markers).toStrictEqual([])
    expect(saved.comments.map(({ author, text }) => ({ author, text }))).toStrictEqual([{ author: "agent", text }])
  })))

it.live.each(htmlRegions)("targets $area on the second HTML option with the shared selector", ({ region, expectedRegion }) =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    const markup = Buffer.from('<button id="row-apron">Kosár</button>')
    const archive = yield* zipFile(folder, [
      member("first/cart.html", markup),
      member("second/cart.html", markup),
    ])
    const meta: UploadMeta = {
      ...base,
      kind: "variants",
      options: ["first", "second"].map((id, index) => ({
        id, label: id, description: "", recommended: index === 1,
        bundle: {
          flavor: "prototype",
          widths: [390],
          states: [{ label: id, folder: id, entry: "cart.html" }],
        },
      })),
    }
    yield* uploadAs(request, "review-variants", meta, (value) => form(value, ["options.zip", archive]))
    const mark = {
      n: 4, note: "Itt nézd a gombot.", optionId: "second",
      anchor: { selector: "#row-apron" }, color: "purple", ...region,
    }
    yield* Effect.promise(() => withHttp(address, async (call) => {
      expect(result(await call("review_annotate", {
        review_id: "review-variants", markers: [mark],
      }))).toStrictEqual({ content: [{ type: "text", text: "Jelölés mentve." }] })
    }))
    const snapshot = yield* readSnapshot(request, "review-variants")
    expect(snapshot.id).toBe("review-variants")
    expect(snapshot.comments).toStrictEqual([])
    expect(snapshot.rounds.map(({ n }) => n)).toStrictEqual([1])
    expect(snapshot.markers).toHaveLength(1)
    expect(snapshot.markers[0]).toMatchObject({
      n: mark.n, optionId: "second", note: mark.note, anchor: { selector: "#row-apron", text: "" },
      color: mark.color, ...expectedRegion,
    })
    expect(snapshot.markers[0]).not.toHaveProperty("picture")
    expect(snapshot.markers[0]).not.toHaveProperty("width")
    expect(snapshot.markers.filter(({ optionId }) => optionId === "first")).toHaveLength(0)
  })))
