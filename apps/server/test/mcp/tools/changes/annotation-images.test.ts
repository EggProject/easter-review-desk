import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import type { InputMark } from "@easter-review-desk/mcp-contract/markers"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { picture } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { image, imageSide, region } from "../../../reviews/marks/samples.ts"
import { withChangesServer, withHttp } from "./fixture.ts"
import { readSnapshot, uploadAs } from "./seed.ts"
import { uploadPair } from "./uploads.ts"

const id = "review-mark"
const imageMark = { ...region, n: 9, note: "Itt nézd." }
const sideMark = { ...imageMark, sideId: "a", width: 390 } as const
const cases = [
  { kind: "spec-vs-result", mark: sideMark },
  { kind: "reference-vs-ours", mark: sideMark },
  { kind: "single", mark: sideMark, media: { sides: [imageSide] } },
  { kind: "variants", mark: { ...imageMark, optionId: "card" }, media: {
    options: [{ id: "card", label: "Kosár", description: "", recommended: true, image }],
  } },
  { kind: "batch", mark: { ...imageMark, frameId: "card" }, media: {
    frames: [{ id: "card", page: "Kosár", image }],
  } },
] as const satisfies readonly {
  kind: UploadMeta["kind"]
  mark: InputMark
  media?: Partial<UploadMeta>
}[]

it.live.each(cases)("keeps the submitted mark number on a $kind review", ({ kind, mark, ...fixture }) =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    if ("media" in fixture) {
      const pixels = yield* picture(390, 24)
      const file = new Blob([pixels], { type: "image/png" })
      yield* uploadAs(request, id, { ...base, kind, ...fixture.media }, (meta) => form(meta, [image.path, file]))
    } else {
      yield* uploadPair(request, folder, id, { kind })
    }
    yield* Effect.promise(() => withHttp(address, async (call) => {
      expect(await call("review_annotate", { review_id: id, markers: [mark] })).toStrictEqual({
        content: [{ type: "text", text: "Jelölés mentve." }],
      })
    }))
    const snapshot = yield* readSnapshot(request, id)
    expect(snapshot.kind).toBe(kind)
    expect(snapshot.rounds.map(({ n }) => n)).toStrictEqual([1])
    expect(snapshot.comments).toStrictEqual([])
    expect(snapshot.markers).toHaveLength(1)
    expect(snapshot.markers[0]).toMatchObject({ ...mark, author: "agent" })
  })))
