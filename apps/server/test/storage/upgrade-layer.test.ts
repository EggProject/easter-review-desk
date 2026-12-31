import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Layer, PlatformError } from "effect"
import { PgClient } from "@effect/sql-pg"
import { Reactivity } from "effect/reactivity"
import { SqlClient } from "effect/sql"
import { storage, storageLayer } from "../../src/config.ts"
import { MediaFinalizer, saveMedia } from "@easter-review-desk/storage/media"
import { assignSubmission } from "@easter-review-desk/review-operations/review-operations"
import { releaseInputs } from "./upgrade-fixture.ts"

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
