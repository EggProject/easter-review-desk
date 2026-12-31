import { StorageSettings } from "../settings.ts"
import { randomUUID } from "node:crypto"
import { join, resolve } from "node:path"
import { Context, Effect, FileSystem, Layer } from "effect"
import type { PlatformError } from "effect/PlatformError"
import { SqlClient } from "effect/sql"

export class MediaFinalizer extends Context.Service<MediaFinalizer, {
  readonly finalize: (staged: string, final: string) => Effect.Effect<void, PlatformError>
}>()("server/storage/MediaFinalizer") {
  static readonly layer = Layer.effect(MediaFinalizer, Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    return MediaFinalizer.of({ finalize: fs.rename })
  }))
}

export const saveMedia = Effect.fn("storage.saveMedia")(function* <A, E, R>(
  dataFolder: string,
  bytes: Uint8Array,
  write: (path: string) => Effect.Effect<A, E, R>,
) {
  const fs = yield* FileSystem.FileSystem
  const { storage } = yield* StorageSettings
  const sql = yield* SqlClient.SqlClient
  const finalizer = yield* MediaFinalizer
  const name = randomUUID()
  const folder = join(resolve(dataFolder), storage.media)
  const staged = join(folder, `.${name}.tmp`)
  const final = join(folder, name)
  const operation = Effect.gen(function* () {
    yield* fs.writeFile(staged, bytes, { flag: "wx" })
    return yield* sql.withTransaction(Effect.gen(function* () {
      const result = yield* write(name)
      yield* finalizer.finalize(staged, final)
      return result
    }))
  })
  return yield* operation.pipe(
    // a moved file is kept on failure: a failed commit is not proven to be a rollback, and a row without its file cannot be recovered
    Effect.ensuring(fs.remove(staged, { force: true }).pipe(Effect.ignore)),
  )
})
