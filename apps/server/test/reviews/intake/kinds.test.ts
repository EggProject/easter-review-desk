import { join } from "node:path"
import { storage } from "../../../src/settings.ts"
import { expect, it } from "@effect/vitest"
import { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { toUploadImage } from "@easter-review-desk/mcp-contract/send-media"
import { Effect, Schema } from "effect"
import { Migrator, SqlClient } from "effect/sql"
import { PgliteMigrator } from "@effect/sql-pglite"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { withStore } from "../../storage/fixtures.ts"
import { migrations, startup } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { TestClock } from "effect/testing"
import { IntakeFolder, readMarks } from "@easter-review-desk/review-operations/review-operations"
import { openQueryHttp } from "../../queries/http.ts"
import { decodeDecision, patchFrame, send } from "../batch/requests.ts"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { inBatchStore, openBatchStore } from "../batch/store.ts"
import { hash, member, picture, readMedia, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { webIntake } from "./http.ts"
import { base, form, json, textItem, upload, uploadHeaders } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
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

it.effect("stores distinct multipart items for the same issue and page and reads submitted marks unchanged in both rounds", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    const at = Date.UTC(2026, 0, 3)
    const pixels = yield* picture(390, 24)
    const pair = yield* zipFile(folder, [member(image.path, pixels), member("after.png", pixels)])
    const page = yield* zipFile(folder, [member("old/main.html", markup)])
    const raw = new Blob([pixels], { type: "image/png" })
    const movie = new Blob([recording], { type: "video/mp4" })
    const side = { sideId: a.id, width: image.width }
    const anchor = { selector: "#action", text: "Continue" }
    const cases = [
      [{ ...base, kind: "before-after", sides: [a, b], options: [option] }, ["pair.zip", pair], side],
      [{ ...base, kind: "spec-vs-result", sides: [a, b] }, ["pair.zip", pair], side],
      [{ ...base, kind: "reference-vs-ours", sides: [a, b] }, ["pair.zip", pair], side],
      [{ ...base, kind: "single", sides: [a] }, [image.path, raw], side],
      [{ ...base, kind: "variants", options: [{ ...option, image }] }, [image.path, raw], { optionId: option.id }],
      [{ ...base, kind: "variants", options: [{ ...option, bundle: { ...mockup, states: [oldPane] } }] },
        ["page.zip", page], { optionId: option.id, anchor }],
      [textItem, undefined, { passage: { side: "before", start: 0, end: 3, quote: "Old" } }],
      [{ ...base, kind: "video", src: "card.mp4" }, ["card.mp4", movie], { time: 2 }],
      [{ ...base, kind: "batch", frames: [{ id: "frame", page: base.page, image }] }, [image.path, raw], { frameId: "frame" }],
      [{ ...base, kind: "html", html: { ...mockup, states: [oldPane] } }, ["page.zip", page], { ...side, anchor }],
    ] as const
    const uploaded = []
    const uploadAt = (path: string, init?: RequestInit) => request(path, init, at)
    for (const [item, file, target] of cases) {
      const marker = { ...target, author: "agent", n: 7, note: "Check the submitted item.", x: 0, y: 0, w: 1, h: 1 } as const
      const meta = { ...item, markers: [marker] } satisfies UploadMeta
      const { reviewId, ...answer } = yield* upload(uploadAt, file === undefined ? form(meta) : form(meta, file), meta.kind)
      expect(reviewId, meta.kind).not.toBe("")
      expect(answer, meta.kind).toStrictEqual({ round: 1, warnings: [], earlierDecisions: [] })
      const state = yield* readState(reviewId)
      expect(state, meta.kind).toMatchObject(meta)
      expect(state.rounds, meta.kind).toHaveLength(1)
      expect(state.rounds[0], meta.kind).toMatchObject({ ...meta, n: 1, at: "2026-01-03T00:00:00.000Z" })
      if (meta.kind === "text") expect(state.media.files).toStrictEqual([])
      uploaded.push({ reviewId, meta, file, marker })
    }
    expect(new Set(cases.map(([meta]) => meta.kind)).size).toBe(9)
    expect(new Set(uploaded.map(({ reviewId }) => reviewId)).size).toBe(cases.length)

    for (const { reviewId, meta, file, marker } of uploaded) {
      const archived = []
      for (const round of [1, 2]) {
        const markers = round === 1 ? [marker] : [3, 7, 5].map((n) => ({ ...marker, n }))
        const expected = markers.map((mark) => ({ ...mark, id: `agent-${String(round)}-${String(mark.n)}` }))
        if (round === 2) {
          const next = { ...meta, reviewId, markers }
          expect(yield* upload(request, file === undefined ? form(next) : form(next, file), meta.kind)).toMatchObject({ reviewId, round })
        }
        expect((yield* readState(reviewId)).markers, meta.kind).toStrictEqual(markers)
        const snapshot = yield* request(`/api/reviews/${reviewId}`)
        expect(snapshot.status, meta.kind).toBe(200)
        expect(Schema.decodeUnknownSync(SnapshotResponse)(yield* json(snapshot)).markers, meta.kind).toStrictEqual(expected)
        const decision = meta.kind === "batch"
          ? yield* Effect.andThen(patchFrame(request, reviewId, "frame", { verdict: "ok" }),
            () => Effect.flatMap(send(request, "POST", `${reviewId}/frames/finish`), decodeDecision))
          : yield* decodeDecision(yield* send(request, "POST", `${reviewId}/decisions`, {
            outcome: "accepted-with-changes", note: "Keep this round.",
            optionId: "options" in meta ? meta.options[0].id : undefined,
          }))
        archived.push({ round, id: decision.id, expected })
      }
      const markList = yield* readMarks(reviewId)
      expect(markList.map(({ markers }) => markers), meta.kind).toStrictEqual(archived.map(({ expected }) => expected))
      for (const { id, round, expected } of archived) {
        const detail = yield* request(`/api/decisions/${id}`)
        expect(detail.status, meta.kind).toBe(200)
        expect(Schema.decodeUnknownSync(DecisionDetail)(yield* json(detail)).round, meta.kind)
          .toMatchObject({ n: round, markers: expected })
      }
    }
  })))

it.effect("runs review, lifecycle and intake migrations in order and reads the exact first round over HTTP", () =>
  inIntakeStore(() => Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const names = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ name: Schema.String })))
    expect(names(yield* sql`SELECT name FROM effect_sql_migrations ORDER BY migration_id`)).toStrictEqual([
      { name: "review" }, { name: "lifecycle" }, { name: "intake" },
    ])
    yield* migrate(migrations)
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
  }), migrations.slice(0, 3)))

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
        expect((yield* readMedia(join(folder, storage.media), stored.media.files, `${pane}/${entry}`)).bytes).toEqual(markup)
      }
      expect(stored.media.files.map(({ path }) => path)).toStrictEqual(["new/card.html", "new/styles.css", "old/main.html"])
    }
  })))

const uploadZeroRegion = Effect.fnUntraced(function* (folder: string) {
  const request = yield* webIntake
  const marker = {
    author: "agent", n: 1, sideId: "a", width: 390, anchor: { selector: "#action", text: "Continue" },
    note: "Check the button.", x: 0, y: 0, w: 0, h: 0,
  } as const
  const html = { ...mockup, states: [oldPane] as const }
  const archive = yield* zipFile(folder, [member("old/main.html", markup)])
  const meta = { ...base, kind: "html", html, markers: [marker] } satisfies UploadMeta
  const { reviewId } = yield* upload(request, form(meta, ["pages.zip", archive]), "explicit HTML region")
  const stored = yield* readState(reviewId)
  expect(stored.markers).toStrictEqual([marker])
  return { reviewId, stored }
})

it.effect("preserves an explicit zero area from a new HTML upload across startup after migration twelve", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const saved = yield* openBatchStore(folder, uploadZeroRegion(folder))
    yield* openBatchStore(folder, Effect.gen(function* () {
      expect(yield* migrate(migrations, startup)).toStrictEqual([])
      expect(yield* readState(saved.reviewId)).toStrictEqual(saved.stored)
    }))
  }))

it.effect("adopts a zero region only when the legacy upload is provably later than step twelve", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const saved = yield* withStore(folder, Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      yield* PgliteMigrator.run({
        loader: Effect.succeed(migrations.slice(0, 12).map((step): Migrator.ResolvedMigration =>
          [step.id, step.name, Effect.succeed(step.run)])),
      })
      yield* sql`SET TIME ZONE 'Europe/Budapest'`
      yield* sql`UPDATE effect_sql_migrations SET created_at = '2026-01-03T11:00:00.000999Z'`
      yield* TestClock.setTime(Date.UTC(2026, 0, 3, 11, 0, 0, 1))
      const upload = yield* uploadZeroRegion(folder).pipe(
        Effect.provideService(IntakeFolder, folder), Effect.provide(ImageService.layer),
      )
      const at = "2026-01-03T11:00:00.001Z"
      expect(yield* sql`SELECT at FROM review_round`).toStrictEqual([{ at }])
      for (const invalid of [
        "", "unknown", "2026-01-03T11:00:00.000Z", "2026-01-03T11:00:00.002", "2027-02-29T12:00:00.000Z",
      ]) {
        yield* sql`UPDATE review_round SET at = ${invalid}`
        expect(yield* Effect.flip(migrate(migrations, startup))).toMatchObject({
          kind: "BadState", message: "Unconverted element mark after migration 12",
        })
      }
      yield* sql`UPDATE review_round SET at = ${at}`
      for (const cutoff of [at, "2026-01-03T11:00:00.001001Z", "2026-01-03T11:00:00.002Z"]) {
        yield* sql`UPDATE effect_sql_migrations SET created_at = ${cutoff}::timestamptz WHERE migration_id = 12`
        expect(yield* Effect.flip(migrate(migrations, startup))).toMatchObject({
          kind: "BadState", message: "Unconverted element mark after migration 12",
        })
      }
      yield* sql`UPDATE effect_sql_migrations SET created_at = '2026-01-03T11:00:00.000999Z' WHERE migration_id = 12`
      expect(yield* migrate(migrations, startup)).toStrictEqual([[13, "better-auth"], [14, "login-attempts"], [15, "eggproject-theme"], [16, "extension-connection"]])
      expect(yield* sql`SELECT adopted FROM desk_migration_history`).toStrictEqual([{ adopted: 12 }])
      expect(yield* sql`SELECT migration_id FROM effect_sql_migrations WHERE checksum IS NOT NULL ORDER BY migration_id`)
        .toStrictEqual([{ migration_id: 13 }, { migration_id: 14 }, { migration_id: 15 }, { migration_id: 16 }])
      return upload
    }))
    yield* openBatchStore(folder, Effect.gen(function* () {
      expect(yield* readState(saved.reviewId)).toStrictEqual(saved.stored)
    }))
  }))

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
      expect(yield* readMedia(join(folder, storage.media), stored.media.files, path)).toMatchObject({ bytes: expected, hash: hash(expected) })
    }

    const src = "recordings/card.mp4"
    const video = yield* zipFile(folder, [member(src, recording)])
    const { reviewId } = yield* upload(request, form({ ...base, kind: "video", src }, ["video.zip", video]), "recording")
    const saved = yield* readState(reviewId)
    expect(saved.src).toBe(src)
    expect(yield* readMedia(join(folder, storage.media), saved.media.files, src)).toMatchObject({ bytes: recording, hash: hash(recording) })
  })))

it.effect("keeps the original mark on only the second HTML option when both pages use the same selector", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const options = [oldPane, newPane].map((pane) => ({
      ...option, id: pane.folder, bundle: { ...mockup, states: [pane] as const },
    }))
    const marker = {
      author: "agent", n: 7, optionId: "new", anchor: { selector: "#action", text: "Continue" },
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
