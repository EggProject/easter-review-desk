import { BunFileSystem } from "@effect/platform-bun"
import { Database } from "bun:sqlite"
import { randomBytes } from "node:crypto"
import { lstat, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Clock, Effect, Predicate, Redacted } from "effect"
import { Pool } from "pg"
import { config, storage } from "../config.ts"
import type { ServerConfig } from "../runtime/config.ts"
import { readPassword } from "../storage/postgres.ts"
import { identity } from "./identity.ts"

async function secretFor(folder: string) {
  const configured = process.env.BETTER_AUTH_SECRET
  if (configured !== undefined) {
    if (configured.length < 32) throw new Error("BETTER_AUTH_SECRET is too short")
    return configured
  }
  const file = join(folder, config.auth.secretFile)
  const key = "BETTER_AUTH_SECRET="
  try {
    await writeFile(file, key + randomBytes(config.auth.secretBytes).toString("hex") + "\n", { mode: 0o600, flag: "wx" })
  } catch (error) {
    if (!Predicate.hasProperty(error, "code") || error.code !== "EEXIST") throw error
  }
  const info = await lstat(file)
  if (!info.isFile() || (info.mode & 0o777) !== 0o600) throw new Error("Invalid auth.env permissions")
  const text = await readFile(file, "utf8")
  if (!/^BETTER_AUTH_SECRET=[0-9a-f]{64,128}\n$/.test(text)) throw new Error("Invalid auth.env")
  return text.slice(key.length).trim()
}

export const openIdentity = Effect.fnUntraced(function* ({ database, dataFolder }: ServerConfig, desk: URL) {
  const clock = yield* Clock.Clock
  const secret = yield* Effect.promise(() => secretFor(dataFolder))
  const password = database.driver === "postgres" ? yield* readPassword(database.passwordFile).pipe(Effect.provide(BunFileSystem.layer)) : undefined
  const connection = yield* Effect.acquireRelease(
    Effect.sync(() => database.driver === "postgres" && password
      ? new Pool({ host: database.host, port: database.port, database: database.database, user: database.user,
        password: Redacted.value(password), max: config.database.postgres.maxConnections })
      : new Database(join(dataFolder, storage.database))),
    (db) => db instanceof Database ? Effect.sync(() => { db.close() }) : Effect.promise(() => db.end()),
  )
  const auth = yield* Effect.promise(() => identity(connection, desk.origin, secret, () => clock.currentTimeMillisUnsafe()))
  return { auth, secret }
})
