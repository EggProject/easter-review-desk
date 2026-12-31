import { expect, it } from "@effect/vitest"
import { Effect, Schema, Struct } from "effect"
import { SqlClient } from "effect/sql"
import { member, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { htmlBundle, htmlMarkup, htmlSample } from "../../../reviews/marks/samples.ts"
import { command, expectPicture, expectedHtmlSelection } from "./pictures.ts"
import { decide, saveMark, uploadAs } from "./seed.ts"
import { withServer } from "./server.ts"
import { decodeResult, withWire } from "./wire.ts"

const anchor = { selector: "#row-apron", text: "Kosár" }
const region = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }
const pictureRegion = { x: 0.2, y: 0.1, w: 0.4, h: 0.3 }

it.live("returns the exact HTML selector, element text, relative region, width and selection-time screenshot bytes", () =>
  withServer(({ address, request, folder }) => Effect.gen(function* () {
    const { mark, file, meta } = yield* htmlSample(folder)
    const capture = yield* Effect.promise(expectedHtmlSelection)
    yield* uploadAs(request, "r-html", meta, (input) => form(input, ["card.zip", file]))
    yield* saveMark(request, "r-html", { ...mark, picture: { ...mark.picture, ...pictureRegion } })
    const firstState = yield* saveMark(request, "r-html", {
      ...Struct.omit(mark, ["htmlPage"]), sideId: "a", note: "Az első állapot.",
    })
    // The intake schema requires a side, but stored HTML marks can omit it.
    const sql = yield* SqlClient.SqlClient
    const [row] = yield* sql<{ marker: string }>`SELECT marker FROM review_mark WHERE id = ${firstState.id}`
    const marker = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)))(row?.marker)
    const legacy = JSON.stringify(Struct.omit(marker, ["sideId"]))
    yield* sql`UPDATE review_mark SET marker = ${legacy} WHERE id = ${firstState.id}`
    expect((yield* decide(request, "r-html", { outcome: "accepted", note: "A HTML így jó." })).id).toBe("D-0001")

    yield* withWire(address, folder, base.sessionId, async (call) => {
      const result = decodeResult(await call({ review_id: "r-html" }))
      const item = result.structuredContent
      const saved = "markers" in item ? item.markers[0] : undefined
      const fallback = "markers" in item ? item.markers[1] : undefined
      if (saved === undefined || !("picture" in saved) || fallback === undefined || !("picture" in fallback)) {
        throw new Error("Expected both HTML selection screenshots")
      }
      await expectPicture(folder, saved.picture.src, capture)
      await expectPicture(folder, fallback.picture.src, capture)
      expect(result).toStrictEqual({ content: [command(saved.picture.src), command(fallback.picture.src)], structuredContent: {
        decisionId: "D-0001", outcome: "accepted", note: "A HTML így jó.",
        markers: [{
          n: 2, note: "Itt nézd a gombot.", sideId: "b", width: 390, color: "blue", anchor, ...region,
          picture: { ...pictureRegion, src: saved.picture.src },
        }, {
          n: 3, note: "Az első állapot.", sideId: "a", width: 390, color: "blue", anchor, ...region,
          picture: { ...region, src: fallback.picture.src },
        }],
      } })
    })
  })))

it.live("returns only the second HTML option's saved mark and screenshot when both options contain the same selector", () =>
  withServer(({ address, request, folder }) => Effect.gen(function* () {
    const { mark } = yield* htmlSample(folder)
    const capture = yield* Effect.promise(expectedHtmlSelection)
    const options = ["first", "second"].map((id) => ({
      id, label: id, description: "", recommended: id === "second",
      bundle: { ...htmlBundle, states: [{ folder: id, entry: "cart.html", label: id }] },
    }))
    const archive = yield* zipFile(folder, options.map(({ id }) => member(`${id}/cart.html`, htmlMarkup)))
    yield* uploadAs(request, "r-html-options", { ...base, kind: "variants", options },
      (input) => form(input, ["options.zip", archive]))
    yield* saveMark(request, "r-html-options", {
      ...Struct.omit(mark, ["sideId"]), kind: "variants", optionId: "second", htmlPage: "second/cart.html",
      note: "Csak a második változaton.",
    })
    expect((yield* decide(request, "r-html-options", { outcome: "accepted", optionId: "second", note: "Így marad." })).id).toBe("D-0001")

    yield* withWire(address, folder, "new-session", async (call) => {
      const result = decodeResult(await call({ review_id: "r-html-options" }))
      const item = result.structuredContent
      if (!("markers" in item)) throw new Error("Expected a decided HTML option")
      const saved = item.markers[0]
      if (saved === undefined || !("picture" in saved)) throw new Error("Expected the option screenshot")
      await expectPicture(folder, saved.picture.src, capture)
      expect(item.markers.filter((marker) => "optionId" in marker && marker.optionId === "first")).toHaveLength(0)
      expect(result).toStrictEqual({ content: [command(saved.picture.src)], structuredContent: {
        decisionId: "D-0001", outcome: "accepted", optionId: "second", note: "Így marad.",
        markers: [{
          n: 1, note: "Csak a második változaton.", optionId: "second", width: 390, color: "blue", anchor, ...region,
          picture: { ...region, src: saved.picture.src },
        }],
      } })
    })
  })))
