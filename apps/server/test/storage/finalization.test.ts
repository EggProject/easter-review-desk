import { storage } from "../../src/settings.ts"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, PlatformError } from "effect"
import { SqlClient } from "effect/sql"
import { join } from "node:path"
import { MediaFinalizer, saveMedia } from "@easter-review-desk/storage/media"
import { bytes, prepare, withStore } from "./fixtures.ts"

it.effect("rolls back a reference and removes staging when finalization fails", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const fs = yield* FileSystem.FileSystem
    yield* prepare
    const result = yield* Effect.exit(saveMedia(folder, bytes, (media) => sql`INSERT INTO fixture_items VALUES ('item', 'record', ${media})`).pipe(
      Effect.provideService(MediaFinalizer, MediaFinalizer.of({ finalize: () => Effect.fail(PlatformError.systemError({
        _tag: "PermissionDenied", module: "FileSystem", method: "rename",
      })) })),
    ))
    expect(result._tag).toBe("Failure")
    expect(yield* sql`SELECT * FROM fixture_items`).toEqual([])
    expect(yield* fs.readDirectory(join(folder, storage.media))).toEqual([])
    const databaseFailure = yield* Effect.exit(saveMedia(folder, bytes, () => sql`INSERT INTO missing_table VALUES ('item')`))
    expect(databaseFailure._tag).toBe("Failure")
    expect(yield* sql`SELECT * FROM fixture_items`).toEqual([])
    expect(yield* fs.readDirectory(join(folder, storage.media))).toEqual([])
  }))
})))
