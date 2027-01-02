import { archiveChecksum } from "@easter-review-desk/review-operations/batch-archive-checksum" with { type: "macro" }
import { join } from "node:path"
import { restoreArchivedBatch } from "@easter-review-desk/review-operations/batch-archive"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { readDeskSnapshot, readSharedTargets } from "@easter-review-desk/review-operations/queries"
import { assignSubmission, decide, IntakeFolder, prepareSave, prepareSubmission } from "@easter-review-desk/review-operations/review-operations"
import { readAllSubmissions } from "@easter-review-desk/review-operations/submissions"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { StorageSettings } from "@easter-review-desk/storage/settings"
import { reviewMigrations } from "@easter-review-desk/storage/migrations"
import { BunFileSystem } from "@effect/platform-bun"
import { PgliteClient } from "@effect/sql-pglite"
import { dataDir } from "@electric-sql/pglite-prepopulatedfs"
import { beforeEach, expect, it } from "@effect/vitest"
import { type Context, Effect, FileSystem, Layer } from "effect"
import { SqlClient } from "effect/sql"
import sharp from "sharp"

const settings = Layer.succeed(StorageSettings, {
  database: { postgres: { collation: "C", port: 5432, maxConnections: 1 } },
  archiveWriteConcurrency: 1, archiveBatchChunks: 1, mediaReadBytes: 1024,
  storage: {
    media: "assets", intakePrefix: ".intake-", archivePrefix: ".archive-", submissionPrefix: ".post-",
    payload: "payload", singleFile: "single", pictures: "images", pictureExtension: ".png", noFollow: true,
  },
})

const database = Layer.unwrap(Effect.map(Effect.promise(dataDir), (loadDataDir) => PgliteClient.layer({ loadDataDir })))

const services = Layer.mergeAll(settings, database, MediaFinalizer.layer, ImageService.layer)
  .pipe(Layer.provideMerge(BunFileSystem.layer))
let context: Context.Context<Layer.Success<typeof services>>

// Each test gets a fresh migrated store. The hook scope closes it after the test.
beforeEach(() => Effect.gen(function* () {
  context = yield* Layer.build(services)
  for (const migration of reviewMigrations(restoreArchivedBatch, archiveChecksum())) {
    yield* migration.run.pipe(Effect.provide(context))
  }
}))

it.live("uses the current round and persisted submissions, and rechecks targets after staging the pictures", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const fs = yield* FileSystem.FileSystem
    const folder = yield* fs.makeTempDirectoryScoped()
    const directory = join(folder, "assets")
    yield* fs.makeDirectory(directory)
    const text = {
      kind: "text", title: "Test", question: "Keep it?", page: "Page", tags: ["tag"],
      before: { label: "Before", text: "Old" }, after: { label: "After", text: "New" },
    } as const
    const first = yield* prepareSave({ ...text, sessionId: "previous", issueKey: "OLD" }, []).pipe(
      Effect.provideService(IntakeFolder, folder),
    )
    const { reviewId } = yield* first
    yield* decide(reviewId, { outcome: "accepted-with-changes", note: "Update" })
    const before = { label: "Before", text: "Old\u0000text" }
    const after = { label: "After", text: "New\ud800text" }
    const next = yield* prepareSave({ ...text, before, after, reviewId, sessionId: "current", issueKey: "TASK-2" }, []).pipe(
      Effect.provideService(IntakeFolder, folder),
    )
    yield* next
    yield* sql`INSERT INTO submission (id, page_url, page_title, sent_at, marks, issue_key)
      VALUES ('before', '', '', '', '[]', 'TASK-1')`
    yield* sql`INSERT INTO review_identity (id) VALUES ('not-on-desk')`
    yield* sql`
      INSERT INTO review_lifecycle (review_id, status, kind, title, issue_key, session_id, options)
      VALUES ('not-on-desk', 'waiting-user', 'text', 'Title', 'hidden', 'private', '[]')
    `
    for (const invalid of [{}, { issueKey: "" }, { sessionId: "", issueKey: "TASK-2" }]) {
      expect(yield* Effect.flip(assignSubmission("before", invalid))).toMatchObject({ reason: "empty-assignment-target" })
    }
    const available = yield* readSharedTargets
    expect(yield* readDeskSnapshot).toMatchObject({ ...available, reviews: [{ id: reviewId, before, after }] })
    expect(available).toStrictEqual({
      sessions: [{ id: "current", folder: "" }],
      issues: [{ key: "TASK-1", title: "" }, { key: "TASK-2", title: "" }],
    })
    const bytes = yield* Effect.promise(() => sharp({ create: { width: 1, height: 1, channels: 3, background: "blue" } }).png().toBuffer())
    const picture = { src: "data:image/png;base64," + bytes.toString("base64"), width: 1, height: 1, x: 0, y: 0, w: 1, h: 1 }
    const input = {
      pageTitle: "Page", pageUrl: "https://example.invalid", marks: [{ note: "", picture }],
      sessionId: "current", issueKey: "TASK-1",
    }
    yield* Effect.scoped(Effect.gen(function* () {
      const write = yield* prepareSubmission(folder, input, "extension")
      yield* assignSubmission("before", { issueKey: "TASK-3" })
      expect(yield* Effect.flip(write)).toMatchObject({ _tag: "SubmissionTargetDenied" })
    }))
    expect(yield* readDeskSnapshot).toMatchObject({
      sessions: [{ id: "current", folder: "" }],
      issues: [{ key: "TASK-2", title: "" }, { key: "TASK-3", title: "" }],
    })
    expect(yield* fs.readDirectory(directory)).toStrictEqual([])
    expect(yield* readAllSubmissions).toMatchObject([{ id: "before", issueKey: "TASK-3" }])
    const write = yield* prepareSubmission(folder, { ...input, issueKey: "TASK-3" }, "extension")
    const saved = yield* write
    expect(yield* readAllSubmissions).toContainEqual(saved)
    expect(yield* fs.readDirectory(directory)).toStrictEqual([saved.id])
    expect(Buffer.from(yield* fs.readFile(join(directory, saved.id, "1.png")))).toEqual(bytes)
  }).pipe(Effect.provide(context)))
