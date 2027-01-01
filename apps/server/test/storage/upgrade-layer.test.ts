import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Layer, PlatformError, Schema } from "effect"
import { PgClient } from "@effect/sql-pg"
import { Reactivity } from "effect/reactivity"
import { SqlClient, SqlConnection } from "effect/sql"
import { config, storage, storageLayer } from "../../src/settings.ts"
import { MediaFinalizer, saveMedia } from "@easter-review-desk/storage/media"
import { preferencesResponse } from "@easter-review-desk/identity/identity"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { openQueryHttp } from "../queries/http.ts"
import { openMedia, readBytes } from "@easter-review-desk/storage/files"
import { readAllSubmissions } from "@easter-review-desk/review-operations/submissions"
import { assignSubmission, IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { releaseInputs } from "./upgrade-fixture.ts"
import { preferences, upgradedRows } from "./upgraded-reference.ts"

// No query can run in this layer. A successful write may publish its staged media.
const transactions = Layer.unwrap(Effect.gen(function* () {
  const client = yield* SqlClient.make({
    acquirer: Effect.die("Unexpected SQL"), compiler: PgClient.makeCompiler(), driver: "test", spanAttributes: [],
  })
  return Layer.mock(SqlClient.SqlClient, { ...client, withTransaction: (operation) => operation })
})).pipe(Layer.provide(Reactivity.layer))
const files = Layer.mergeAll(transactions, MediaFinalizer.layer, storageLayer).pipe(Layer.provideMerge(BunFileSystem.layer))
const prepare = Effect.gen(function* () {
  const folder = yield* tempFolder
  const directory = join(folder, storage.media)
  const filesystem = yield* FileSystem.FileSystem
  yield* filesystem.makeDirectory(directory)
  const { media } = yield* releaseInputs
  return { folder, directory, filesystem, media, bytes: Buffer.from(media.base64, "base64") }
})

it.effect("publishes the original bytes with the name returned by a successful write", () =>
  Effect.gen(function* () {
    const { folder, directory, filesystem, bytes, media } = yield* prepare
    const name = yield* saveMedia(folder, bytes, Effect.succeed)
    expect(yield* filesystem.readDirectory(directory)).toEqual([name])
    expect(Buffer.from(yield* filesystem.readFile(join(directory, name))).toString("base64")).toBe(media.base64)
  }).pipe(Effect.provide(files)))

it.effect("discards staged bytes when the assignment has no target", () =>
  Effect.gen(function* () {
    const { folder, directory, filesystem, bytes, media } = yield* prepare
    const error = yield* Effect.flip(saveMedia(folder, bytes, () => assignSubmission(media.submission, {})))
    expect(error).toMatchObject({ _tag: "SubmissionRefusal", reason: "empty-assignment-target" })
    expect(yield* filesystem.readDirectory(directory)).toEqual([])
  }).pipe(Effect.provide(files)))

it.effect("reports a storage failure and removes the staged file", () =>
  Effect.gen(function* () {
    const { folder, directory, filesystem, bytes } = yield* prepare
    const failure = PlatformError.systemError({ _tag: "PermissionDenied", module: "FileSystem", method: "rename" })
    const blocked = Layer.succeed(MediaFinalizer, { finalize: () => Effect.fail(failure) })
    const error = yield* Effect.flip(saveMedia(folder, bytes, Effect.succeed).pipe(Effect.provide(blocked)))
    expect(error).toBe(failure)
    expect(yield* filesystem.readDirectory(directory)).toEqual([])
  }).pipe(Effect.provide(files)))

// The mock supplies the projected rows to the real readers. No driver or database runs.
const storedRows = (rows: ReturnType<typeof upgradedRows>) => {
  const [decision] = rows.review_decision
  const [intake] = rows.review_intake
  const [lifecycle] = rows.review_lifecycle
  const results = new Map<string, readonly object[]>([
    ["review_lifecycle", [{
      ...lifecycle, sessionId: lifecycle.session_id, issueKey: lifecycle.issue_key, withdrawalReason: lifecycle.withdrawal_reason,
    }]],
    ["review_round", rows.review_round.map(row => ({ ...row, batch: null }))],
    ["review_decision", [{
      ...decision, reviewId: decision.review_id, reviewTitle: decision.review_title, issueKey: decision.issue_key,
      sessionId: decision.session_id, optionId: decision.option_id, optionLabel: decision.option_label,
      n: intake.n, content: intake.content, media: intake.media, roundAt: rows.review_round[0].at,
    }]],
    ["review_comment", []],
    ["submission", rows.submission.map(row => ({
      ...row, pageUrl: row.page_url, pageTitle: row.page_title, sentAt: row.sent_at, issueKey: row.issue_key, sessionId: row.session_id,
    }))],
  ])
  return Layer.mock(SqlConnection.Connection, {
    executeUnprepared: statement => /^(BEGIN|SAVEPOINT|COMMIT|ROLLBACK)\b/.test(statement)
      ? Effect.succeed([]) : Effect.die("Unexpected statement"),
    execute: (statement, [identifier, round]) => {
      const table = /FROM (\w+)/.exec(statement)?.[1]
      const byDecision = table === "review_decision" && statement.includes("WHERE d.id")
      if (table?.startsWith("review_") && identifier !== (byDecision ? decision.id : lifecycle.review_id)) return Effect.succeed([])
      if (table === "review_mark") return Effect.succeed(rows.review_mark.filter(row => round === undefined || row.round === round))
      if (table === "review_intake") return Effect.succeed(rows.review_intake
        .filter(row => round === undefined || row.n === round).map(row => ({ ...row, id: row.decision_id })))
      const result = table && results.get(table)
      return result ? Effect.succeed(result) : Effect.die("Unexpected query")
    },
  })
}

it.effect("reads the migrated accounts, preferences, limits, rights and review data without a database", () =>
  Effect.gen(function* () {
    const { records, expected, review } = yield* releaseInputs
    const rows = upgradedRows(records)
    for (const [index, saved] of [preferences.classic, preferences.current, preferences.unset].entries()) {
      const user = rows.user[index]
      if (!user) throw new Error("Missing user")
      const account = rows.account.find(row => row.userId === user.id)
      expect(account).toMatchObject({ accountId: user.id, providerId: "credential" })
      expect(rows.apikey[index]?.referenceId).toBe(user.id)
      const response = preferencesResponse(user)
      expect(response.status).toBe(200)
      expect(yield* Effect.promise(() => response.text())).toBe(JSON.stringify(saved))
    }
    expect(rows.desk_attempt).toStrictEqual([{
      email: "unset@example.invalid", attempts: config.auth.attempts, until_ms: Date.UTC(2026, 11, 23, 12) + config.auth.lockMs,
    }])
    expect(rows.apikey).toMatchObject(records.permissions)
    const { folder, directory, filesystem, media, bytes } = yield* prepare
    yield* filesystem.makeDirectory(join(directory, media.submission))
    yield* filesystem.writeFile(join(directory, media.submission, media.name), bytes)
    const connection = yield* SqlConnection.Connection.pipe(Effect.provide(storedRows(rows)))
    const client = yield* SqlClient.make({
      acquirer: Effect.succeed(connection), compiler: PgClient.makeCompiler(), driver: "test", spanAttributes: [],
    }).pipe(Effect.provide(Reactivity.layer))
    const { request } = yield* openQueryHttp.pipe(
      Effect.provideService(IntakeFolder, folder),
      Effect.provideService(SqlClient.SqlClient, client),
      Effect.provide(ImageService.layer),
    )
    for (const [name, path] of [
      ["review", "/api/reviews/" + review], ["decision", "/api/decisions/D-0001"],
      ["missing", "/api/reviews/missing"], ["screenshot", media.src],
    ] as const) {
      const result = yield* request(path)
      const body = name === "screenshot"
        ? Buffer.from(yield* Effect.promise(() => result.arrayBuffer())).toString("base64")
        : yield* Effect.promise(() => result.text())
      expect({ status: result.status, contentType: result.headers.get("content-type"), body }, name)
        .toStrictEqual(expected.responses[name])
    }
    const missing = yield* request("/api/decisions/D-0002")
    expect(missing.status).toBe(404)
    expect(missing.headers.get("content-type")).toBe("application/json")
    expect(yield* Effect.promise(() => missing.text())).toBe('{"_tag":"NotFound"}')
    const submissions = yield* readAllSubmissions.pipe(Effect.provideService(SqlClient.SqlClient, client))
    expect(submissions).toHaveLength(1)
    const [submission] = submissions
    expect(submission?.sessionId).toBeUndefined()
    expect(submission?.marks[0]?.picture.src).toBe(media.src)
    const response = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))
    expect({ ...submission, sessionId: "review-session" }).toStrictEqual(response(expected.responses.assign?.body))
    const { file, size } = yield* openMedia(folder, media.submission + "/" + media.name)
    expect(Buffer.from(yield* readBytes(file, 0, size)).toString("base64")).toBe(media.base64)
  }).pipe(Effect.provide(files)))
