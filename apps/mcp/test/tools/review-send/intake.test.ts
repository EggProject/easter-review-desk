import { join } from "node:path"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { openEventHttp } from "../../../../server/test/events/http.ts"
import { inBatchStore } from "../../../../server/test/reviews/batch/store.ts"
import { hash, picture, readMedia } from "../../../../server/test/reviews/intake/assets.ts"
import { form, json, textItem, upload } from "../../../../server/test/reviews/intake/requests.ts"
import { readState } from "../../../../server/test/reviews/intake/state.ts"
import { archive, pair, question, sample, text, widthWarning } from "./samples.ts"
import { callSend, decodeSend, listTools, withSendWire } from "./wire.ts"

const decodeError = Schema.decodeUnknownSync(ToolError)
const decodeSnapshot = Schema.decodeUnknownSync(SnapshotResponse)
const decodeTools = Schema.decodeUnknownSync(Schema.Struct({
  tools: Schema.Tuple([Schema.Struct({ name: Schema.String, description: Schema.String })]),
}))
const send = (address: string, folder: string, input: Readonly<Record<string, unknown>>) => Effect.promise(async () => {
  let result: unknown
  await withSendWire(address, join(folder, "profile"), join(folder, "missing-chrome"), async (wire) => {
    result = await callSend(wire, input)
  })
  return decodeSend(result).structuredContent
})

it.live("sends a media-only ten-picture ZIP and returns only the previous decision matching both issue and page", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const sql = yield* SqlClient.SqlClient
    const { input, files } = yield* Effect.promise(() => pair(folder))
    for (const [id, issueKey, page] of [
      ["decision-both", input.issue, input.page],
      ["decision-issue", input.issue, "Elsewhere"],
      ["decision-page", "OTHER", input.page],
    ]) {
      const { reviewId } = yield* upload(web.request, form({ ...textItem, issueKey, page }), "prior review")
      yield* sql`
        INSERT INTO review_decision
          (id, review_id, review_title, issue_key, session_id, outcome, option_label, note, at)
        VALUES (${id}, ${reviewId}, ${textItem.title}, ${issueKey}, ${textItem.sessionId},
          'accepted', 'Marad', 'Mehet.', '2026-03-02T10:00:00Z')
      `
    }
    const options = [{ id: "plain", label: "Marad", description: "A gomb marad a helyén.", recommended: true }]
    const markers = [{ n: 1, note: "Itt nézd a gombot.", sideId: "a", width: 390, x: 0, y: 0.25, w: 1, h: 0.5 }]
    const result = yield* send(web.url, folder, { ...input, options, markers })
    expect(result.id).not.toBe("")
    expect(result.round).toBe(1)
    expect(result.previousDecisions).toEqual([{
      id: "decision-both", outcome: "accepted", optionLabel: "Marad", note: "Mehet.",
      reviewTitle: textItem.title, at: "2026-03-02T10:00:00Z",
    }])
    expect(result.delivery).toBe("neither")
    expect(result.warnings).toEqual([
      "Hiba: a Review Desk felülete Chrome-ot kíván", "No browser reported the notification outcome.",
    ])
    const state = yield* readState(result.id)
    expect(state).toMatchObject({ id: result.id, question, status: "waiting-user", tags: input.tags })
    const snapshot = decodeSnapshot(yield* json(yield* web.request(`/api/reviews/${result.id}`)))
    expect(snapshot).toMatchObject({ options, markers, issueKey: input.issue, page: input.page })
    expect(state.media.files).toHaveLength(10)
    expect(state.sides).toStrictEqual(input.sides.map(({ id, label, shots }) => ({
      id, label, images: shots.map(({ src, ...shot }) => ({ path: src, ...shot })),
    })))
    for (const { name, bytes } of files) {
      const saved = yield* readMedia(folder, state.media.files, name)
      expect(saved.hash).toBe(hash(bytes))
      expect(saved.bytes).toEqual(Buffer.from(bytes))
    }
  })))

it.live("persists supplied options and marks and reports the separate 320 versus 400 width warning", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const { input } = yield* Effect.promise(() => pair(folder, true))
    const options = [{ id: "plain", label: "Marad", description: "A gomb marad a helyén.", recommended: true }]
    const saved = yield* send(web.url, folder, { ...input, options })
    expect(saved.warnings).toContain(widthWarning)
    const snapshot = decodeSnapshot(yield* json(yield* web.request(`/api/reviews/${saved.id}`)))
    expect(snapshot).toMatchObject({
      id: saved.id, title: input.title, issueKey: input.issue, page: input.page, question,
      options, markers: input.markers?.map((mark) => ({ ...mark, author: "agent" })),
      sides: [{ shots: [
        expect.objectContaining({ width: 320, measuredWidth: 400, height: 300 }), expect.anything(),
      ] }, expect.anything()],
    })
  })))

it.live("saves two text versions through stdio without an upload and lists the public upload rules", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const saved = yield* Effect.promise(async () => {
      let payload: unknown
      await withSendWire(web.url, join(folder, "profile"), join(folder, "missing-chrome"), async (wire) => {
        const { tools: [tool] } = decodeTools(await listTools(wire))
        expect(tool.name).toBe("review_send")
        expect(tool.description).toMatch(/readable local file path.*2 MB \(2,000,000 bytes\).*one ZIP.*multiple files.*HTML mockups and prototypes always use a ZIP.*archive-relative paths/)
        payload = await callSend(wire, text)
      })
      return decodeSend(payload).structuredContent
    })
    const stored = yield* readState(saved.id)
    expect(saved.round).toBe(1)
    expect(stored).toMatchObject(text)
    expect(stored.media.files).toEqual([])
  })))

it.live("uploads an unchanged two-megabyte single PNG from outside the project", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const path = join(folder, "outside.png")
    const png = yield* picture(390, 85)
    const bytes = Buffer.alloc(2_000_000)
    png.copy(bytes)
    yield* Effect.promise(() => Bun.write(path, bytes))
    const result = yield* send(web.url, folder, { ...sample("one local image of 2000000 bytes"), upload: path })
    const state = yield* readState(result.id)
    expect(result.round).toBe(1)
    expect((yield* readMedia(folder, state.media.files, "outside.png")).bytes).toEqual(bytes)
  })))

it.live("returns the failed local read and real ZIP rejection without creating an item", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const sql = yield* SqlClient.SqlClient
    const missing = join(folder, "missing.zip")
    const rejected = join(folder, "rejected.zip")
    yield* Effect.promise(() => archive(rejected, [{ name: "../outside.png", bytes: new Uint8Array([0]) }]))
    yield* Effect.promise(() => withSendWire(web.url, join(folder, "profile"), join(folder, "missing-chrome"), async (wire) => {
      const pairInput = sample("ZIP with multi-file media only")
      const error = decodeError(await callSend(wire, { ...pairInput, upload: missing })).content[0].text
      expect(error).toContain(missing)
      expect(error).toContain("ENOENT")
      const rejection = decodeError(await callSend(wire, { ...pairInput, upload: rejected })).content[0].text
      expect(rejection).toContain("../outside.png")
      expect(rejection).toContain("unsafe-path")
    }))
    expect(yield* sql`SELECT id FROM review_identity`).toEqual([])
  })))

it.live("stores exact variant sentences and recommendations with one picture or HTML bundle and the current member", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const input = sample("mixed picture and HTML options")
    const pictured = sample("picture options and archive current")
    if (input.kind !== "variants" || pictured.kind !== "variants" || pictured.current === undefined) {
      throw new Error("Missing variant golden")
    }
    const current = yield* picture(320, 90)
    const option = yield* picture(390, 100)
    const html = new TextEncoder().encode("<!doctype html><title>Kosár</title>")
    const path = join(folder, "variants.zip")
    yield* Effect.promise(() => archive(path, [
      { name: "current/menu.png", bytes: current }, { name: "menu/390.png", bytes: option },
      { name: "next/index.html", bytes: html },
    ]))
    const saved = yield* send(web.url, folder, { ...input, current: pictured.current, upload: path })
    const state = yield* readState(saved.id)
    expect(state.current).toEqual({ path: "current/menu.png", width: 320, commit: "commit-current" })
    expect(state.options).toStrictEqual([
      {
        id: "plain", label: "Marad", description: "A gomb marad a helyén.", recommended: true,
        image: { path: "menu/390.png", width: 390, commit: "commit-menu" },
      },
      {
        id: "next", label: "Mellette", description: "A gomb átkerül.", recommended: false,
        bundle: { flavor: "prototype", widths: [320, 1280], states: [{ label: "Mellette", folder: "next", entry: "index.html" }] },
      },
    ])
    for (const [name, bytes] of [["current/menu.png", current], ["menu/390.png", option], ["next/index.html", html]] as const) {
      expect((yield* readMedia(folder, state.media.files, name)).bytes).toEqual(Buffer.from(bytes))
    }
  })))

it.live("reads the exact video bytes from the declared src archive member", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const input = sample("video archive member")
    const src = "recordings/clip.mp4"
    const bytes = yield* Effect.promise(() =>
      Bun.file(new URL("../../../../../packages/test-kit/fixtures/prototype/media/recording.mp4", import.meta.url)).bytes())
    const path = join(folder, "recording.zip")
    yield* Effect.promise(() => archive(path, [{ name: src, bytes }]))
    const saved = yield* send(web.url, folder, { ...input, upload: path })
    const state = yield* readState(saved.id)
    expect(state.src).toBe(src)
    expect((yield* readMedia(folder, state.media.files, src)).bytes).toEqual(Buffer.from(bytes))
  })))
