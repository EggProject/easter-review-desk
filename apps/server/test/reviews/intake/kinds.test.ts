import { expect, it } from "@effect/vitest"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { toUploadImage } from "@easter-review-desk-mcp/contract/mcp/send-media"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { hash, member, picture, readMedia, zipFile } from "./assets.ts"
import { webIntake } from "./http.ts"
import { base, form, json, textItem, upload, uploadHeaders } from "./requests.ts"
import { readState } from "./state.ts"
import { inIntakeStore } from "./store.ts"

const image = { path: "card.png", width: 390, commit: "current-code" }
const a = { id: "a", label: "Before", images: [image] } as const
const b = { id: "b", label: "After", images: [{ ...image, path: "after.png" }] } as const
const option = { id: "lower", label: "Lower", description: "Move the button below the price.", recommended: true }
const mockup = { flavor: "mockup", widths: [390, 1280] } as const
const oldPane = { label: "Before", folder: "old", entry: "main.html" }
const newPane = { label: "After", folder: "new", entry: "card.html" }
const markup = Buffer.from('<button id="action">Continue</button>')
const recording = Buffer.from("recording fixture bytes")

it.effect("stores nine distinct multipart items in round one, including both texts without a file", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    yield* TestClock.setTime(Date.UTC(2026, 0, 3))
    const request = yield* webIntake
    const pixels = yield* picture(390, 24)
    const pair = yield* zipFile(folder, [member(image.path, pixels), member("after.png", pixels)])
    const page = yield* zipFile(folder, [member("old/main.html", markup)])
    const raw = new Blob([pixels], { type: "image/png" })
    const movie = new Blob([recording], { type: "video/mp4" })
    const cases = [
      [ { ...base, kind: "before-after", sides: [a, b], options: [option] }, ["pair.zip", pair] ],
      [ { ...base, kind: "spec-vs-result", sides: [a, b] }, ["pair.zip", pair] ],
      [ { ...base, kind: "reference-vs-ours", sides: [a, b] }, ["pair.zip", pair] ],
      [ { ...base, kind: "single", sides: [a] }, [image.path, raw] ],
      [ { ...base, kind: "variants", options: [{ ...option, image }] }, [image.path, raw] ],
      [ textItem, undefined ],
      [ { ...base, kind: "video", src: "card.mp4" }, ["card.mp4", movie] ],
      [ { ...base, kind: "batch", frames: [{ id: "frame", page: base.page, image }] }, [image.path, raw] ],
      [ { ...base, kind: "html", html: { ...mockup, states: [oldPane] } }, ["page.zip", page] ],
    ] as const satisfies readonly (readonly [UploadMeta, (readonly [string, Blob]) | undefined])[]
    const ids = new Set<string>()
    for (const [meta, file] of cases) {
      const { reviewId, ...answer } = yield* upload(request, file === undefined ? form(meta) : form(meta, file), meta.kind)
      expect(reviewId, meta.kind).not.toBe("")
      ids.add(reviewId)
      expect(answer, meta.kind).toStrictEqual({ round: 1, warnings: [], earlierDecisions: [], delivery: "window" })
      const state = yield* readState(reviewId)
      expect(state, meta.kind).toMatchObject(meta)
      expect(state.rounds, meta.kind).toHaveLength(1)
      expect(state.rounds[0], meta.kind).toMatchObject({ ...meta, n: 1, at: "2026-01-03T00:00:00.000Z" })
      if (meta.kind === "text") expect(state.media.files).toStrictEqual([])
    }
    expect(ids.size).toBe(9)
  })))

it.effect("runs review, lifecycle and intake migrations in order and reads the exact first round over HTTP", () =>
  inIntakeStore(() => Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const names = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ name: Schema.String })))
    expect(names(yield* sql`SELECT name FROM effect_sql_migrations ORDER BY migration_id`)).toStrictEqual([
      { name: "review" }, { name: "lifecycle" }, { name: "intake" },
    ])
    expect(yield* sql`SELECT id FROM review_identity`).toStrictEqual([])
    yield* TestClock.setTime(Date.UTC(2026, 0, 3))
    const request = yield* webIntake
    const { reviewId } = yield* upload(request, form(textItem), "text")
    const response = yield* request(`/fixture/state/${reviewId}`)
    expect(response.status).toBe(200)
    const round = {
      ...textItem, n: 1, at: "2026-01-03T00:00:00.000Z", summary: "",
      media: { files: [], pictures: [] }, decisionId: null,
    }
    expect(yield* json(response)).toStrictEqual({
      ...round, id: reviewId, status: "waiting-user", rounds: [round], decisions: [],
    })
  })))

it.effect("keeps the submitted single HTML bundle and both ordered HTML folder and entry references", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const archive = yield* zipFile(folder, [
      member("old/main.html", markup), member("new/card.html", markup), member("new/styles.css", Buffer.from("button{}")),
    ])
    for (const states of [[oldPane], [oldPane, newPane]] as const) {
      const html = { ...mockup, states }
      const answer = yield* upload(request, form({ ...base, kind: "html", html }, ["pages.zip", archive]),
        `HTML with ${String(states.length)} panes`)
      const stored = yield* readState(answer.reviewId)
      expect(stored.html).toStrictEqual(html)
      for (const { folder: pane, entry } of states) {
        expect((yield* readMedia(folder, stored.media.files, `${pane}/${entry}`)).bytes).toEqual(markup)
      }
      expect(stored.media.files.map(({ path }) => path)).toStrictEqual(["new/card.html", "new/styles.css", "old/main.html"])
    }
  })))

it.effect("stores mixed variant and current picture bytes, option descriptions and recording bytes", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const currentBytes = yield* picture(320, 25)
    const optionBytes = yield* picture(390, 45)
    const current = toUploadImage({ src: "current/card.png", width: 320, commit: "current-capture" })
    const options = [
      { ...option, image },
      { id: "html", label: "HTML", description: "Inspect the button in the live card.", recommended: false,
        bundle: { ...mockup, states: [newPane] } },
    ]
    const choices = yield* zipFile(folder, [
      member(current.path, currentBytes), member(image.path, optionBytes), member("new/card.html", markup),
    ])
    const variants = yield* upload(request, form({ ...base, kind: "variants", current, options }, ["options.zip", choices]), "variants")
    const stored = yield* readState(variants.reviewId)
    expect(stored.current).toStrictEqual({ path: "current/card.png", width: 320, commit: "current-capture" })
    expect(stored.options).toStrictEqual(options)
    for (const [path, expected] of [[current.path, currentBytes], [image.path, optionBytes], ["new/card.html", markup]] as const) {
      expect(yield* readMedia(folder, stored.media.files, path)).toMatchObject({ bytes: expected, hash: hash(expected) })
    }

    const src = "recordings/card.mp4"
    const video = yield* zipFile(folder, [member(src, recording)])
    const { reviewId } = yield* upload(request, form({ ...base, kind: "video", src }, ["video.zip", video]), "recording")
    const saved = yield* readState(reviewId)
    expect(saved.src).toBe(src)
    expect(yield* readMedia(folder, saved.media.files, src)).toMatchObject({ bytes: recording, hash: hash(recording) })
  })))

it.effect("keeps the original mark on only the second HTML option when both pages use the same selector", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const options = [oldPane, newPane].map((pane) => ({
      ...option, id: pane.folder, bundle: { ...mockup, states: [pane] as const },
    }))
    const marker = {
      author: "agent", optionId: "new", anchor: { selector: "#action", text: "Continue" },
      note: "Does the second button have enough space?", x: 0, y: 0, w: 1, h: 1,
    } as const
    const archive = yield* zipFile(folder, [member("old/main.html", markup), member("new/card.html", markup)])
    const meta = { ...base, kind: "variants", options, markers: [marker] } satisfies UploadMeta
    const { reviewId } = yield* upload(request, form(meta, ["options.zip", archive]), "marked HTML variants")
    const stored = yield* readState(reviewId)
    expect(stored.options).toStrictEqual(options)
    expect(stored.markers).toStrictEqual([marker])
    expect(stored.markers?.filter(({ optionId }) => optionId === "old")).toStrictEqual([])
    expect(stored.markers?.filter(({ optionId }) => optionId === "new")).toStrictEqual([marker])
    for (const optionId of [undefined, 2]) {
      const response = yield* request("/api/reviews/", { method: "POST", headers: uploadHeaders, body:
        form({ ...meta, markers: [{ ...marker, optionId }] }, ["options.zip", archive]),
      })
      expect(response.status, `optionId ${String(optionId)}`).toBe(400)
    }
  })))
