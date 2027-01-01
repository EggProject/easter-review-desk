import { BunFileSystem } from "@effect/platform-bun"
import { randomBytes } from "node:crypto"
import { lstat, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Clock, Effect, Predicate, Redacted } from "effect"
import { Pool } from "pg"
import type { IdentitySettings } from "../settings.ts"
import { storageSettings } from "@easter-review-desk/storage/settings"
import { type DatabaseConfig, readPassword } from "@easter-review-desk/storage/storage"
import { identity } from "./identity.ts"

async function secretFor(folder: string, config: IdentitySettings) {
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

export const openIdentity = Effect.fnUntraced(function* (
  { database, dataFolder }: { readonly database: DatabaseConfig; readonly dataFolder: string },
  desk: URL,
  config: IdentitySettings,
) {
  const clock = yield* Clock.Clock
  const secret = yield* Effect.promise(() => secretFor(dataFolder, config))
  const password = yield* readPassword(database.passwordFile).pipe(Effect.provide(BunFileSystem.layer))
  const report = Effect.runSyncWith(yield* Effect.context())
  const interrupted = () => { report(Effect.logWarning("PostgreSQL closed an active authentication connection")) }
  const pool = (max?: number) => Effect.acquireRelease(
    Effect.sync(() => {
      const connection = new Pool({
        host: database.host, port: database.port, database: database.database, user: database.user,
        password: Redacted.value(password), ...(max === undefined ? {} : { max }),
      })
      // Never log a disconnected client or its credentials.
      connection.on("error", () => { report(Effect.logWarning("PostgreSQL closed an idle authentication connection")) })
      connection.on("acquire", (client) => { client.on("error", interrupted) })
      connection.on("release", (_error, client) => { client.removeListener("error", interrupted) })
      return connection
    }),
    (connection) => Effect.promise(() => connection.end()),
  )
  const connection = yield* pool(storageSettings.fields.database.fields.postgres.fields.maxConnections.literal)
  const preferencesDatabase = yield* pool()
  const auth = yield* Effect.promise(() =>
    identity(connection, desk.origin, secret, () => clock.currentTimeMillisUnsafe(), config))
  return { auth: Object.assign(auth, { preferencesDatabase }), secret }
})
