import { openTestPostgres } from "../../../runtime/postgres.ts"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { Effect } from "effect"

const entry = fileURLToPath(new URL("../../../../dist/integration/worker/server-entry.js", import.meta.url))

export const startServer = Effect.fnUntraced(function* (folder: string, ...ids: readonly string[]) {
  yield* openTestPostgres(folder)
  const { child } = yield* Effect.acquireRelease(
    Effect.sync(() => {
      const child = spawn(process.execPath, [entry, folder, ...ids], { stdio: ["ignore", "pipe", "inherit"] })
      return { child, closed: once(child, "close") }
    }),
    ({ child, closed }) => Effect.promise(async () => {
      child.kill()
      await closed
    }),
  )
  return yield* Effect.promise(async () => {
    const lines = createInterface({ input: child.stdout })
    try {
      for await (const line of lines) return new URL(line).origin
    } finally {
      lines.close()
    }
    throw new Error("Bun exited before the fixture server was ready")
  })
})
