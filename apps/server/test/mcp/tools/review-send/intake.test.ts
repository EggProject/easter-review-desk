import { storage } from "../../../../src/settings.ts"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { rawUploadLimit } from "@easter-review-desk/http-contract/reviews/upload-limit"
import { join } from "node:path"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { ToolError } from "@easter-review-desk/mcp-contract/errors"
import { expect, it } from "@effect/vitest"
import { Clock, Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { arrivalDeadlineMs } from "@easter-review-desk/event-delivery/arrival"
import { makeEventHttp, openEventHttp } from "../../../events/http.ts"
import { inBatchStore } from "../../../reviews/batch/store.ts"
import { hash, member, picture, readMedia } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { form, json, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { readState } from "../../../reviews/intake/state.ts"
import { writeZip } from "@easter-review-desk/test-fixtures/server/uploads/archive/zip-writer"
import { pairManifest } from "./pair-manifest.ts"
import { pairSample, question, sample, text, widthWarning } from "@easter-review-desk/test-fixtures/server/mcp/tools/review-send/samples"
import { callSend, decodeSend, listTools, withSendWire } from "./wire.ts"

const archive = (path: string, files: readonly { readonly name: string; readonly bytes: Uint8Array }[]) =>
  writeZip(path, files.map(({ name, bytes }) => member(name, bytes)))

const decodeError = Schema.decodeUnknownSync(ToolError)
const decodeSnapshot = Schema.decodeUnknownSync(SnapshotResponse)
const decodeTools = Schema.decodeUnknownSync(Schema.Struct({
  tools: Schema.Tuple([Schema.Struct({ name: Schema.String, description: Schema.String })]),
}))
const openSendHttp = Effect.gen(function* () {
  const clock = yield* TestClock.make()
  return yield* makeEventHttp((request, _arrival, forward) => {
    if (!new URL(request.url).pathname.startsWith(eventsRoutes.getArrivalOutcome.replace(":reviewId", ""))) return undefined
    return clock.adjust(arrivalDeadlineMs).pipe(Effect.andThen(Effect.promise(() => forward(request))))
  }).pipe(Effect.provideService(Clock.Clock, clock))
})
const send = (address: string, folder: string, input: Readonly<Record<string, unknown>>) => Effect.promise(async () => {
  let result: unknown
  await withSendWire(address, async (wire) => {
    result = await callSend(wire, input)
  })
  return decodeSend(result).structuredContent
})

it.live("sends a media-only ten-picture ZIP and returns only the previous decision matching both issue and page", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openSendHttp
    const sql = yield* SqlClient.SqlClient
    const { input, files } = pairSample(folder)
    yield* archive(input.upload, files)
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
    const region = { x: 0, y: 0.25, w: 1, h: 0.5 }
    const markers = [
      { ...region, n: 3, note: "Itt nézd a gombot.", sideId: "a", width: 390 },
      { ...region, n: 7, note: "Itt nézd az árat.", sideId: "b", width: 480 },
      { ...region, n: 5, note: "Itt nézd a címet.", sideId: "a", width: 1280 },
    ]
    const result = yield* send(web.url, folder, { ...input, options, markers })
    expect(result.id).not.toBe("")
    expect(result.round).toBe(1)
    expect(result.previousDecisions).toEqual([{
      id: "decision-both", outcome: "accepted", optionLabel: "Marad", note: "Mehet.",
      reviewTitle: textItem.title, at: "2026-03-02T10:00:00Z",
    }])
    expect(result.delivery).toBe("neither")
    expect(result.warnings).toEqual([
      "No browser reported the notification outcome.",
    ])
    const state = yield* readState(result.id)
    expect(state).toMatchObject({ id: result.id, question, status: "waiting-user", tags: input.tags })
    const snapshot = decodeSnapshot(yield* json(yield* web.request(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(result.id)))))
    expect(snapshot).toMatchObject({ options, markers, issueKey: input.issue, page: input.page })
    expect(state.media.files).toHaveLength(10)
    expect(state.sides).toStrictEqual(pairManifest.map(({ id, label, images }) => ({
      id, label, images: images.map(({ path, width, commit }) => ({ path, width, commit })),
    })))
    for (const { path, sha256 } of pairManifest.flatMap(({ images }) => [...images])) {
      const fixture = files.find(({ name }) => name === path)
      if (fixture === undefined) throw new Error(`Missing fixture for ${path}`)
      const saved = yield* readMedia(join(folder, storage.media), state.media.files, path)
      expect(saved.hash).toBe(sha256)
      expect(hash(saved.bytes)).toBe(sha256)
      expect(saved.bytes).toEqual(Buffer.from(fixture.bytes))
    }
  })))

it.live("keeps reversed HTML panes and the full element and explicit area through review_send", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openSendHttp
    const path = join(folder, "panes.zip")
    const current = new TextEncoder().encode('<!doctype html><button id="current">Current</button>')
    const next = new TextEncoder().encode('<!doctype html><button id="next">Next</button>')
    yield* archive(path, [
      { name: "current/index.html", bytes: current }, { name: "next/start.html", bytes: next },
    ])
    const a = { id: "a", label: "Current", folder: "current", entry: "index.html" }
    const b = { id: "b", label: "Next", folder: "next", entry: "start.html" }
    const markers = [
      { n: 7, note: "Review next button.", sideId: "b", width: 320, anchor: { selector: "#next" } },
      { n: 3, note: "Review current button.", sideId: "a", width: 320, anchor: { selector: "#current" },
        x: 0.25, y: 0.5, w: 0.5, h: 0.25 },
    ]
    const saved = yield* send(web.url, folder, {
      ...sample("two HTML states"), upload: path, html: { flavor: "prototype", widths: [320], panes: [b, a] }, markers,
    })
    const state = yield* readState(saved.id)
    const expected = [{ ...markers[0], x: 0, y: 0, w: 1, h: 1 }, markers[1]]
    expect(state.markers).toMatchObject(expected)
    const currentMedia = yield* readMedia(join(folder, storage.media), state.media.files, "current/index.html")
    const nextMedia = yield* readMedia(join(folder, storage.media), state.media.files, "next/start.html")
    expect(currentMedia.bytes).toEqual(Buffer.from(current))
    expect(nextMedia.bytes).toEqual(Buffer.from(next))
    const snapshot = decodeSnapshot(yield* json(yield* web.request(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(saved.id)))))
    expect(snapshot).toMatchObject({
      markers: expected,
      panes: [
        { id: "a", label: "Current", bundle: { entry: "index.html", files: { "index.html": `/api/media/${encodeURIComponent(currentMedia.name)}` } } },
        { id: "b", label: "Next", bundle: { entry: "start.html", files: { "start.html": `/api/media/${encodeURIComponent(nextMedia.name)}` } } },
      ],
    })
  })))

it.live("rejects duplicate HTML pane ids and a lone pane b without creating an item", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const sql = yield* SqlClient.SqlClient
    const path = join(folder, "pane.zip")
    yield* archive(path, [
      { name: "current/index.html", bytes: new TextEncoder().encode("<!doctype html><title>Current</title>") },
    ])
    const pane = { id: "b", label: "Current", folder: "current", entry: "index.html" }
    yield* Effect.promise(() => withSendWire(web.url, async (wire) => {
      for (const [panes, message] of [
        [[pane, pane], "Duplicate HTML pane id: b"],
        [[pane], "HTML pane b requires pane a."],
      ] as const) {
        const result = await callSend(wire, {
          ...sample("one HTML state"), upload: path, markers: [], html: { flavor: "mockup", widths: [320], panes },
        })
        expect(decodeError(result).content[0].text).toBe(message)
      }
    }))
    expect(yield* sql`SELECT id FROM review_identity`).toEqual([])
  })))

it.live("persists supplied options and marks and reports the separate 320 versus 400 width warning", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openSendHttp
    const { input, files } = pairSample(folder, true)
    yield* archive(input.upload, files)
    const options = [{ id: "plain", label: "Marad", description: "A gomb marad a helyén.", recommended: true }]
    const saved = yield* send(web.url, folder, { ...input, options })
    expect(saved.warnings).toContain(widthWarning)
    const snapshot = decodeSnapshot(yield* json(yield* web.request(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(saved.id)))))
    expect(snapshot).toMatchObject({
      id: saved.id, title: input.title, issueKey: input.issue, page: input.page, question,
      options, markers: input.markers?.map((mark) => ({ ...mark, author: "agent" })),
      sides: [{ shots: [
        expect.objectContaining({ width: 320, measuredWidth: 400, height: 300 }), expect.anything(),
      ] }, expect.anything()],
    })
  })))

it.live("saves two text versions through HTTP without an upload and lists the public upload rules", () =>
  inBatchStore(() => Effect.gen(function* () {
    const web = yield* openSendHttp
    const saved = yield* Effect.promise(async () => {
      let payload: unknown
      await withSendWire(web.url, async (wire) => {
        const { tools: [tool] } = decodeTools(await listTools(wire))
        expect(tool.name).toBe("review_send")
        expect(tool.description).toMatch(/signed upload.*5 MB \(5,000,000 bytes\).*one ZIP.*multiple files.*HTML mockups and prototypes always use a ZIP.*archive-relative paths/)
        payload = await callSend(wire, text)
      })
      return decodeSend(payload).structuredContent
    })
    const stored = yield* readState(saved.id)
    expect(saved.round).toBe(1)
    expect(stored).toMatchObject(text)
    expect(stored.media.files).toEqual([])
  })))

it.live.each([rawUploadLimit - 1, rawUploadLimit])("uploads an unchanged single PNG of %i bytes from outside the project", (size) =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openSendHttp
    const path = join(folder, "outside.png")
    const png = yield* picture(390, 85)
    const bytes = Buffer.alloc(size)
    png.copy(bytes)
    yield* Effect.promise(() => Bun.write(path, bytes))
    const result = yield* send(web.url, folder, { ...sample("one local image of 5000000 bytes"), upload: path })
    const state = yield* readState(result.id)
    expect(result.round).toBe(1)
    const saved = yield* readMedia(join(folder, storage.media), state.media.files, "outside.png")
    expect(bytes.equals(saved.bytes)).toBe(true)
  })))

it.live("requires a ZIP for 5,000,001 bytes, HTML panes and HTML options without saving an item", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const sql = yield* SqlClient.SqlClient
    const large = join(folder, "outside.png")
    const html = join(folder, "index.html")
    yield* Effect.promise(() => Bun.write(large, Buffer.alloc(rawUploadLimit + 1)))
    yield* Effect.promise(() => Bun.write(html, "<p>Card</p>"))
    yield* Effect.promise(() => withSendWire(web.url, async (wire) => {
      for (const [name, path] of [
        ["one local image of 5000000 bytes", large],
        ["local video", large],
        ["one HTML state", html],
        ["two HTML states", html],
        ["two HTML options sharing a selector", html],
      ] as const) {
        const result = await callSend(wire, { ...sample(name), upload: path })
        const message = decodeError(result).content[0].text
        if (path === html) expect(message, name).toContain("file.type: Expected")
        else expect(message, name).toBe("The upload must be a ZIP.")
      }
    }))
    expect(yield* sql`SELECT id FROM review_identity`).toEqual([])
  })))

it.live("returns the failed local read and real ZIP rejection without creating an item", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openEventHttp
    const sql = yield* SqlClient.SqlClient
    const missing = join(folder, "missing.zip")
    const rejected = join(folder, "rejected.zip")
    yield* archive(rejected, [{ name: "../outside.png", bytes: new Uint8Array([0]) }])
    yield* Effect.promise(() => withSendWire(web.url, async (wire) => {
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
    const web = yield* openSendHttp
    const input = sample("mixed picture and HTML options")
    const pictured = sample("picture options and archive current")
    if (input.kind !== "variants" || pictured.kind !== "variants" || pictured.current === undefined) {
      throw new Error("Missing variant golden")
    }
    const current = yield* picture(320, 90)
    const option = yield* picture(390, 100)
    const html = new TextEncoder().encode("<!doctype html><title>Kosár</title>")
    const path = join(folder, "variants.zip")
    yield* archive(path, [
      { name: "current/menu.png", bytes: current }, { name: "menu/390.png", bytes: option },
      { name: "next/index.html", bytes: html },
    ])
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
      expect((yield* readMedia(join(folder, storage.media), state.media.files, name)).bytes).toEqual(Buffer.from(bytes))
    }
  })))

it.live("reads the exact video bytes from the declared src archive member", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openSendHttp
    const input = sample("video archive member")
    const src = "recordings/clip.mp4"
    const bytes = yield* Effect.promise(() =>
      Bun.file(new URL("../../../../../../packages/test-kit/fixtures/prototype/media/recording.mp4", import.meta.url)).bytes())
    const path = join(folder, "recording.zip")
    yield* archive(path, [{ name: src, bytes }])
    const saved = yield* send(web.url, folder, { ...input, upload: path })
    const state = yield* readState(saved.id)
    expect(state.src).toBe(src)
    const savedMedia = yield* readMedia(join(folder, storage.media), state.media.files, src)
    expect(Buffer.from(bytes).equals(savedMedia.bytes)).toBe(true)
  })))

it.live.each(["local", "archive"])("keeps %s video bytes across valid and refused HTTP corrections", (sourceKind) =>
  inBatchStore((folder) => Effect.gen(function* () {
    const web = yield* openSendHttp
    const sql = yield* SqlClient.SqlClient
    const local = sample("local video")
    const zipped = sample("video archive member")
    const source = "recordings/clip.mp4"
    const rawPath = join(folder, "local.mp4")
    const zipPath = join(folder, "recording.zip")
    const original = Buffer.from("local video bytes")
    const archived = Buffer.from("archive video bytes")
    yield* Effect.promise(() => Bun.write(rawPath, original))
    yield* archive(zipPath, [{ name: source, bytes: archived }])
    const raw = { ...local, upload: rawPath }
    const zip = { ...zipped, upload: zipPath, src: source }
    const failures = [
      { input: { ...raw, upload: join(folder, "missing.mp4") }, message: "missing.mp4" },
      { input: { ...zip, src: "recordings/missing.mp4" }, message: "recordings/missing.mp4" },
    ]
    const verify = Effect.fnUntraced(function* (id: string, name: string, bytes: Buffer) {
      const state = yield* readState(id)
      expect(state.src).toBe(name)
      expect((yield* readMedia(join(folder, storage.media), state.media.files, name)).bytes).toStrictEqual(bytes)
      return state
    })
    const [first, second] = sourceKind === "local" ? [raw, zip] as const : [zip, raw] as const
    const created = yield* send(web.url, folder, first)
    expect(created.round).toBe(1)
    const isRaw = first.upload === rawPath
    const previous = yield* verify(created.id, isRaw ? "local.mp4" : source, isRaw ? original : archived)
    const rows = yield* sql`SELECT * FROM review_intake ORDER BY review_id, n`
    const correction = { review_id: created.id, summary: "Replace the recording." }
    yield* Effect.promise(() => withSendWire(web.url, async (wire) => {
      for (const { input, message } of failures) {
        expect(decodeError(await callSend(wire, input)).content[0].text).toContain(message)
        expect(decodeError(await callSend(wire, { ...input, ...correction })).content[0].text).toContain(message)
      }
    }))
    expect(yield* sql`SELECT * FROM review_intake ORDER BY review_id, n`).toStrictEqual(rows)
    expect(yield* verify(created.id, isRaw ? "local.mp4" : source, isRaw ? original : archived)).toStrictEqual(previous)
    const corrected = yield* send(web.url, folder, { ...second, ...correction })
    expect(corrected).toMatchObject({ id: created.id, round: 2 })
    yield* verify(created.id, isRaw ? source : "local.mp4", isRaw ? archived : original)
  })))
