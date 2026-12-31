import { StorageSettings } from "../settings.ts"
import { resolve, join } from "node:path"
import { Effect, FileSystem, Layer } from "effect"
import type { DatabaseConfig } from "./database.ts"
import { postgresStore } from "./postgres.ts"

export const openStore = <Services, Error>(dataFolder: string, database: Layer.Layer<Services, Error>) =>
  Layer.unwrap(Effect.gen(function* () {
    const { storage } = yield* StorageSettings
    const filesystem = yield* FileSystem.FileSystem
    yield* filesystem.makeDirectory(join(resolve(dataFolder), storage.media), { recursive: true })
    return database
  }))

export const storeLayer = (dataFolder: string, database: DatabaseConfig) =>
  openStore(dataFolder, postgresStore(database))
