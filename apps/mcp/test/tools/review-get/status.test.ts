import { readdir, unlink } from "node:fs/promises"
import { basename, join } from "node:path"
import { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { base, form } from "../../../../server/test/reviews/intake/requests.ts"
import { changeMark, send } from "../../../../server/test/reviews/marks/requests.ts"
import { image, imageBytes, imageSide, region, textItem } from "../../../../server/test/reviews/marks/samples.ts"
import { decide, uploadAs } from "./seed.ts"
import { withServer } from "./server.ts"
import { decodeResult, listTools, withWire } from "./wire.ts"

const decodeError = Schema.decodeUnknownSync(ToolError)

it.live("returns the caller-only list and immediate waiting and verbatim comment-only goldens", () =>
  withServer(({ address, request, folder }) => Effect.gen(function* () {
    yield* uploadAs(request, "r-pending", textItem, form)
    yield* uploadAs(request, "r-comment", textItem, form)
    yield* uploadAs(request, "r-closed", textItem, form)
    yield* uploadAs(request, "r-other", { ...textItem, sessionId: "other-session" }, form)
    yield* decide(request, "r-closed", { outcome: "accepted", note: "Rendben." })
    for (const [author, text] of [
      ["user", "Miért került lejjebb?"],
      ["agent", "The layout changed."],
      ["user", "  Maradjon ott.\nKöszönöm! "],
    ]) {
      expect((yield* send(request, "r-comment/comments", "POST", { author, text })).status).toBe(200)
    }

    yield* withWire(address, folder, base.sessionId, async (call, wire) => {
      expect(await listTools(wire)).toMatchObject({
        result: { tools: [{ name: "review_get", inputSchema: { properties: { review_id: { type: "string" } } } }] },
      })
      expect(decodeResult(await call())).toStrictEqual({ content: [], structuredContent: { reviews: [
        { id: "r-closed", status: "decided" },
        { id: "r-comment", status: "waiting-user" },
        { id: "r-pending", status: "waiting-user" },
      ] } })
      expect(decodeResult(await call({ review_id: "r-pending" }))).toStrictEqual({
        content: [], structuredContent: { status: "waiting-user", comments: [] },
      })
      expect(decodeResult(await call({ review_id: "r-comment" }))).toStrictEqual({
        content: [], structuredContent: { status: "waiting-user", comments: ["Miért került lejjebb?", "  Maradjon ott.\nKöszönöm! "] },
      })
    })
    yield* withWire(address, folder, "empty-session", async (call) => {
      expect(decodeResult(await call())).toStrictEqual({ content: [], structuredContent: { reviews: [] } })
    })
  })))

it.live("reports unknown IDs and missing media through stdio and removes earlier downloads on failure", () =>
  withServer(({ address, request, folder }) => Effect.gen(function* () {
    const source = yield* imageBytes
    const meta = { ...base, kind: "single", sides: [imageSide] }
    const { reviewId } = yield* uploadAs(request, "r-media", meta,
      (input) => form(input, [image.path, new Blob([source], { type: "image/png" })]))
    const mark = { ...region, kind: "single", sideId: "a", width: 390, author: "user", note: "A gomb legyen itt." }
    yield* changeMark(request, "POST", `${reviewId}/markers`, mark)
    const { picture } = yield* changeMark(request, "POST", `${reviewId}/markers`, { ...mark, note: "Ez a kép hiányzik." })
    if (picture === undefined) throw new Error("Expected the saved crop")
    yield* decide(request, reviewId, { outcome: "accepted", note: "Maradjon ott." })
    const key = basename(picture.src)
    expect((yield* request(picture.src)).status).toBe(200)
    yield* Effect.promise(() => unlink(join(folder, "media", key)))
    expect((yield* request(picture.src)).status).toBe(404)

    yield* withWire(address, folder, base.sessionId, async (call) => {
      expect(await call({ review_id: "r-missing" })).toStrictEqual({
        isError: true, content: [{ type: "text", text: "r-missing: ismeretlen tétel." }],
      })
      expect(await call({ review_id: reviewId })).toStrictEqual({
        isError: true, content: [{ type: "text", text: `${picture.src}: a kivágott kép nem olvasható. HTTP 404.` }],
      })
      expect((await readdir(folder)).filter((name) => name.startsWith("review-crops-"))).toStrictEqual([])
    })
  })))

it.live("rejects malformed input and requires the session variable only for an ID-free list", () =>
  withServer(({ address, request, folder }) => Effect.gen(function* () {
    yield* uploadAs(request, "r-explicit", textItem, form)
    yield* withWire(address, folder, undefined, async (call) => {
      expect(decodeError(await call({ review_id: 42 })).content[0].text).toContain("review_id")
      expect(decodeError(await call()).content[0].text).toContain("CLAUDE_CODE_SESSION_ID")
      expect(decodeResult(await call({ review_id: "r-explicit" }))).toStrictEqual({
        content: [], structuredContent: { status: "waiting-user", comments: [] },
      })
    })
  })))
