import { Effect } from "effect"
import { runMain } from "../../src/runtime/run-main.ts"
import { openTestPostgres, postgresFlags } from "./postgres.ts"

const [entry, folder, ...flags] = Bun.argv.slice(2)
if (!entry || !folder) throw new Error("Expected a server entry and a private data folder")

runMain(Effect.scoped(Effect.gen(function* () {
  const database = yield* openTestPostgres(folder)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.spawn([process.execPath, entry, "--data-dir", folder, ...postgresFlags(database), ...flags], {
      stdout: "inherit", stderr: "inherit",
    })),
    (child) => Effect.promise(async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      await child.exited
    }),
  )
  const code = yield* Effect.promise(() => server.exited)
  if (code !== 0) return yield* Effect.die(new Error("Server exited with code " + String(code)))
})))
