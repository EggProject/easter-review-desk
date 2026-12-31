import { migrate, MigrationFailure, storeLayer, type StoreMigrator } from "@easter-review-desk/storage/storage"
import { BunFileSystem } from "@effect/platform-bun"
import { Context, Effect, Layer } from "effect"
import { type SqlClient, SqlError } from "effect/sql"
import { storageLayer } from "../config.ts"
import type { ServerConfig } from "./config.ts"
import { MigrationPlan, startup } from "./store.ts"

type Store = ReturnType<typeof storeLayer>
type Open = (...args: Parameters<typeof storeLayer>) =>
  Layer.Layer<SqlClient.SqlClient | StoreMigrator, Layer.Error<Store>, Layer.Services<Store>>

export const OpenStore = Context.Reference<Open>("server/runtime/OpenStore", {
  defaultValue: () => storeLayer,
})

export const prepareStore = Effect.fnUntraced(function* ({ dataFolder, database }: Pick<ServerConfig, "dataFolder" | "database">) {
  const open = yield* OpenStore
  const context = yield* Layer.build(open(dataFolder, database).pipe(
    Layer.provide(storageLayer), Layer.provide(BunFileSystem.layer),
  ))
  yield* migrate(yield* MigrationPlan, startup).pipe(
    Effect.provideContext(context),
    Effect.mapError(error => {
      if (error._tag === "SqlError") return new MigrationFailure(null, {
        kind: "Failed", message: `PostgreSQL migration failed (${error.reason._tag})`,
      }, error.reason._tag)
      const version = error instanceof MigrationFailure ? error.version : null
      return new MigrationFailure(version, { kind: error.kind, message: error.message },
        SqlError.isSqlError(error.cause) ? error.cause.reason._tag : null)
    }),
  )
  return context
})
