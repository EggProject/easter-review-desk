import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { Effect, Schema } from "effect"

const entry = fileURLToPath(new URL("./restart-entry.ts", import.meta.url))

export const startTaskProcess = Effect.fnUntraced(function* (folder: string, fixtureId?: string) {
  const { child, exited } = yield* Effect.acquireRelease(
    Effect.sync(() => {
      const child = spawn(process.execPath, [entry, folder, ...(fixtureId === undefined ? [] : [fixtureId])], {
        stdio: ["ignore", "pipe", "inherit"],
      })
      const exited = new Promise<void>((resolve, reject) => {
        child.once("close", () => { resolve() })
        child.once("error", reject)
      })
      return { child, exited }
    }),
    ({ child, exited }) => Effect.promise(async () => {
      child.kill()
      await exited
    }),
  )
  return yield* Effect.promise(async () => {
    const lines = createInterface({ input: child.stdout })
    try {
      for await (const line of lines) return new URL(Schema.decodeUnknownSync(Schema.NonEmptyString)(line)).origin
    } finally {
      lines.close()
    }
    await exited
    throw new Error("Bun exited before the task server was ready")
  })
})
