import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-bun"
import { Context, Layer } from "effect"
import { SqlClient } from "effect/sql"
import { StoreMigrator } from "./migrator.ts"

// SQLite enforces foreign keys only when each connection asks for it.
export const sqliteStore = (filename: string) => Layer.mergeAll(
  SqliteClient.layer({ filename }).pipe(
    Layer.tap((context) => {
      const sql = Context.get(context, SqlClient.SqlClient)
      return sql`PRAGMA foreign_keys = ON`
    }),
  ),
  Layer.succeed(StoreMigrator, StoreMigrator.of({ run: SqliteMigrator.run })),
)
