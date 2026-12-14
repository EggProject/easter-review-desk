import { expect, it } from "@effect/vitest"
import { Effect, Struct } from "effect"
import { SqlClient } from "effect/sql"
import { member, zipFile } from "../../../../server/test/reviews/intake/assets.ts"
import { base, form } from "../../../../server/test/reviews/intake/requests.ts"
import { changeMark } from "../../../../server/test/reviews/marks/requests.ts"
import { htmlBundle, htmlMarkup, htmlSample } from "../../../../server/test/reviews/marks/samples.ts"
import { expectPicture, expectedHtmlSelection } from "./pictures.ts"
import { decide, uploadAs } from "./seed.ts"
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
    yield* changeMark(request, "POST", "r-html/markers", { ...mark, picture: { ...mark.picture, ...pictureRegion } })
    const firstState = yield* changeMark(request, "POST", "r-html/markers", {
      ...Struct.omit(mark, ["htmlPage"]), sideId: "a", note: "Az első állapot.",
    })
    // The intake schema requires a side, but stored HTML marks can omit it.
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE review_mark SET marker = json_remove(marker, '$.sideId') WHERE id = ${firstState.id}`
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
      expect(result).toStrictEqual({ content: [], structuredContent: {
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
    yield* changeMark(request, "POST", "r-html-options/markers", {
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
      expect(result).toStrictEqual({ content: [], structuredContent: {
        decisionId: "D-0001", outcome: "accepted", optionId: "second", note: "Így marad.",
        markers: [{
          n: 1, note: "Csak a második változaton.", optionId: "second", width: 390, color: "blue", anchor, ...region,
          picture: { ...region, src: saved.picture.src },
        }],
      } })
    })
  })))
