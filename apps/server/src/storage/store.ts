import { resolve, join } from "node:path"
import { SqliteClient } from "@effect/sql-sqlite-bun"
import { Effect, FileSystem, Layer } from "effect"

export const storeLayer = (dataFolder: string) => {
  const folder = resolve(dataFolder)
  return Layer.unwrap(Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    yield* fs.makeDirectory(join(folder, "media"), { recursive: true })
    return SqliteClient.layer({ filename: join(folder, "store.sqlite") })
  }))
}
