import { config } from "../../src/settings.ts"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"

const main = fileURLToPath(new URL("../../dist/runtime/main.js", import.meta.url))

// The production entry with database flags: it exits with a non-zero code and names the flag or the cause.
const start = Effect.fnUntraced(function* (folder: string, flags: ReadonlyArray<string>) {
  const child = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.spawn([process.execPath, main, "--data-dir", folder, "--port", "0", ...flags], {
      cwd: folder, stdout: "pipe", stderr: "pipe",
    })),
    (running) => Effect.promise(async () => { running.kill(); await running.exited }),
  )
  const [status, stdout, stderr] = yield* Effect.promise(() => Promise.all([
    child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
  ]))
  return { status, output: stdout + stderr }
})

const postgres = (folder: string) => ["--postgres-host", folder, "--postgres-database", "review_desk",
  "--postgres-user", "review_desk", "--postgres-password-file", join(folder, "password")]

it.live.each([
  { name: "the removed driver option", flags: (folder: string) => [...postgres(folder), "--database", "postgres"], key: "database" },
  { name: "no database settings", flags: () => [], key: "postgres-host" },
  { name: "a missing host", flags: () => ["--postgres-database", "review_desk",
    "--postgres-user", "review_desk", "--postgres-password-file", "password"], key: "postgres-host" },
  { name: "an invalid port", flags: (folder: string) => [...postgres(folder), "--postgres-port", "0"], key: "postgres-port" },
  { name: "a missing password file", flags: postgres, key: "--postgres-password-file" },
])("exits with a non-zero code and names $key for $name", ({ flags, key }) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { status, output } = yield* start(folder, flags(folder))
    expect(status).not.toBe(0)
    expect(output).toContain(key)
  })))

it.live("reports an unreachable PostgreSQL server as a typed error without waiting for a timeout", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* Effect.promise(() => writeFile(join(folder, "password"), "secret-password\n"))
    const { status, output } = yield* start(folder, postgres(folder))
    expect(status).not.toBe(0)
    expect(output).toContain(`PostgreSQL is not reachable at ${folder}:${String(config.database.postgres.port)}`)
    expect(output).not.toContain("secret-password")
  })))
