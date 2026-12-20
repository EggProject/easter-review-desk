import { storage } from "../config.ts"
import { resolve, join } from "node:path"
import { SqliteClient } from "@effect/sql-sqlite-bun"
import { Context, Effect, FileSystem, Layer } from "effect"
import { SqlClient } from "effect/sql"

export const storeLayer = (dataFolder: string) => {
  const folder = resolve(dataFolder)
  return Layer.unwrap(Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    yield* fs.makeDirectory(join(folder, storage.media), { recursive: true })
    return SqliteClient.layer({ filename: join(folder, storage.database) }).pipe(
      Layer.tap((context) => {
        const sql = Context.get(context, SqlClient.SqlClient)
        return sql`PRAGMA foreign_keys = ON`
      }),
    )
  }))
}
