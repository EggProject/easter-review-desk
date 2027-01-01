import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { migrate } from "@easter-review-desk/storage/storage"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { config } from "../../src/settings.ts"
import { migrations } from "../../src/runtime/store.ts"
import { withStore } from "../storage/fixtures.ts"
import { entry } from "./bundled-entry.ts"
import { openTestPostgres, postgresFlags } from "./postgres.ts"

it.live.each([13, 14, 15])("prints only the version and kind of migration %i on stderr and exits before readiness", version =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      yield* migrate(version === 15 ? migrations : migrations.slice(0, 12))
      const sql = yield* SqlClient.SqlClient
      if (version === 13) yield* sql`CREATE TABLE "user" ("private data" text)`
      else if (version === 14) yield* sql`CREATE TABLE desk_attempt ("private data" text)`
      else yield* sql`UPDATE effect_sql_migrations SET checksum = NULL WHERE migration_id = 15`
    }))
    const database = yield* openTestPostgres(folder)
    const child = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.spawn([
        process.execPath, fileURLToPath(entry), "--data-dir", folder, "--port", "0", ...postgresFlags(database),
      ], { cwd: folder, stdout: "pipe", stderr: "pipe" })),
      process => Effect.promise(async () => {
        if (process.exitCode === null) process.kill()
        await process.exited
      }),
    )
    const [exit, output, error] = yield* Effect.promise(() => Promise.all([
      child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
    ]))
    expect(exit).toBe(1)
    expect(output).toBe("")
    expect(error).toBe(JSON.stringify({ version, kind: "BadState" }) + "\n")
    expect(yield* Effect.promise(() => Bun.file(join(folder, config.auth.secretFile)).exists())).toBe(false)
  }))
