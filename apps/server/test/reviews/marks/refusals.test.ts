import { storage } from "../../../src/settings.ts"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { form, json, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { webMarks } from "./http.ts"
import { changeMark, send } from "./requests.ts"
import { htmlSample, textMark } from "./samples.ts"
import { readFixtureState } from "./state.ts"
import { inMarkStore } from "./store.ts"

const snapshot = Effect.fnUntraced(function* (folder: string, reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  const fs = yield* FileSystem.FileSystem
  const media = join(folder, storage.media)
  const paths = (yield* fs.readDirectory(media, { recursive: true })).sort()
  const files = yield* Effect.forEach(paths, (path) => Effect.gen(function* () {
    const file = join(media, path)
    if ((yield* fs.stat(file)).type !== "File") return { path }
    return { path, bytes: yield* fs.readFile(file) }
  }))
  const state = yield* readFixtureState(reviewId)
  return {
    markers: state.rounds.map(({ n, markers }) => ({ n, markers })), files,
    uploads: yield* sql`SELECT review_id, n, content, media FROM review_intake ORDER BY review_id, n`,
    ownRows: yield* sql`SELECT * FROM review_mark ORDER BY review_id, n`,
  }
})

const cases = [
  ["editing an agent HTML mark", "PATCH", "agent", { note: "Agent rewrite." }, 409, "author"],
  ["deleting an agent HTML mark", "DELETE", "agent", undefined, 409, "author"],
  ["using a text target on an HTML item", "POST", "item", textMark, 409, "kind"],
  ["using the archive page from a different HTML side", "POST", "wrong-page", undefined, 409, "kind"],
  ["using a malformed HTML selection picture", "POST", "bad-picture", undefined, 409, "kind"],
  ["saving an HTML mark with a whitespace-only note", "POST", "empty-note", undefined, 409, "note"],
  ["editing a user HTML mark with a whitespace-only note", "PATCH", "user", { note: " \t" }, 409, "note"],
  ["saving an HTML mark with the wrong width type", "POST", "bad-width", undefined, 400, undefined],
  ["saving a new mark after an HTML item is closed", "POST", "closed", undefined, 409, "status"],
  ["editing a user mark after an HTML item is closed", "PATCH", "closed", { note: "Closed edit." }, 409, "status"],
  ["deleting a user mark after an HTML item is closed", "DELETE", "closed", undefined, 409, "status"],
  ["saving an HTML mark for an unknown item", "POST", "missing-item", undefined, 404, undefined],
  ["editing an unknown marker", "PATCH", "missing-mark", { note: "Missing mark edit." }, 404, undefined],
  ["deleting an unknown marker", "DELETE", "missing-mark", undefined, 404, undefined],
] as const

it.effect.each(cases)("%s leaves both authors, every stored field and all media bytes unchanged",
  ([label, method, target, payload, status, reason]) =>
    inMarkStore((folder) => Effect.gen(function* () {
      const request = yield* webMarks(folder)
      const { meta, mark, file } = yield* htmlSample(folder)
      const { reviewId } = yield* upload(request, form(meta, ["cart.zip", file]), label)
      const path = `${reviewId}/markers`
      const own = yield* changeMark(request, "POST", path, mark)
      if (target === "closed") {
        const closed = yield* send(request, `${reviewId}/decisions`, "POST", { outcome: "accepted", note: "" })
        expect(closed.status).toBe(200)
        expect((yield* readFixtureState(reviewId)).status).toBe("decided")
      }

      const before = yield* snapshot(folder, reviewId)
      expect(before.markers[0]?.markers.map(({ author }) => author)).toStrictEqual(["agent", "user"])
      const route = target === "missing-item" ? "missing/markers"
        : target === "missing-mark" ? `${path}/unknown`
        : target === "agent" ? `${path}/agent-1-1`
        : method === "POST" ? path : `${path}/${own.id}`
      const input = target === "wrong-page" ? { ...mark, htmlPage: "before/cart.html" }
        : target === "bad-picture" ? { ...mark, picture: { ...mark.picture, src: "data:image/png;base64,AAAA" } }
        : target === "empty-note" ? { ...mark, note: " \t" }
        : target === "bad-width" ? { ...mark, width: "390" }
        : payload ?? (method === "POST" ? mark : undefined)
      const response = yield* send(request, route, method, input)
      expect(response.status, label).toBe(status)
      if (reason !== undefined) expect(yield* json(response), label).toStrictEqual({ _tag: "Refused", reason })
      expect(yield* snapshot(folder, reviewId), label).toStrictEqual(before)
    })))
