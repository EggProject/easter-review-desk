import { deskFetch } from "@easter-review-desk/test-kit/browser/login"
import { execFileSync, spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { mkdirSync } from "node:fs"
import { createInterface } from "node:readline"
import { expect } from "@effect/vitest"
import { composeFile, type Stack } from "./stack.ts"

const compose = (stack: Stack) => ["compose", "--env-file", stack.env, "-f", composeFile]

// Let Compose bind a directory owned by the test user instead of creating one as root.
export function dataFolder(stack: Stack) {
  const folder = stack.values.get("DATA_DIR")
  if (!folder) throw new Error("Missing test data folder")
  mkdirSync(folder, { recursive: true })
  return folder
}

// Use the running application's own flags, password file and identity code without exposing the database port.
const create = String.raw`
import { Effect } from "effect"
import { openIdentity } from "./apps/server/src/auth/open.ts"
import { runServerCommand } from "./apps/server/src/runtime/config.ts"
import { runMain } from "./apps/server/src/runtime/run-main.ts"
const { email, password, origin } = JSON.parse(await Bun.stdin.text())
const flags = (await Bun.file("/proc/1/cmdline").text()).split("\0").slice(2).filter(Boolean)
runMain(runServerCommand(flags, config => Effect.scoped(Effect.gen(function* () {
  const { auth } = yield* openIdentity(config, new URL(origin))
  yield* Effect.promise(() => auth.api.createUser({ body: { email, password, name: "Reader", role: "admin" } }))
}))))
`

export function seedReader(stack: Stack) {
  const reader = { email: randomUUID() + "@example.invalid", password: randomUUID() }
  execFileSync("docker", [...compose(stack), "exec", "-T", "app", "bun", "-e", create], {
    env: stack.environment, input: JSON.stringify({ ...reader, origin: stack.desk }),
  })
  return reader
}

const query = ["exec", "-T", "postgres", "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", "review_desk", "-d", "review_desk"]

// PGlite serializes its transactions. Here the identity pool and the writer share a real PostgreSQL server.
export async function checkConcurrentSession(stack: Stack) {
  const expiry = () => stack.compose(...query, "-c", 'SELECT extract(epoch FROM "expiresAt") FROM desk_auth_session').trim()
  stack.compose(...query, "-c", `UPDATE desk_auth_session SET "expiresAt" = "expiresAt" - interval '2 days'`)
  const before = Number(expiry())
  const writer = spawn("docker", [...compose(stack), ...query], { env: stack.environment, stdio: ["pipe", "pipe", "inherit"] })
  const finished = once(writer, "close")
  const replies = createInterface({ input: writer.stdout })
  try {
    writer.stdin.write("BEGIN; LOCK TABLE submission IN ACCESS EXCLUSIVE MODE; SELECT 'locked';\n")
    const first = await replies[Symbol.asyncIterator]().next()
    expect(first.value).toBe("locked")
    const ticket = await deskFetch(stack.desk + "/api/html-ticket", {
      method: "POST", headers: { origin: stack.desk }, signal: AbortSignal.timeout(10000),
    })
    expect(ticket.status).toBe(200)
    expect(await ticket.text()).not.toBe("")
    expect(Number(expiry())).toBeGreaterThan(before)
  } finally {
    writer.stdin.end("ROLLBACK;\n")
    replies.close()
    expect(await finished).toEqual([0, null])
  }
}
