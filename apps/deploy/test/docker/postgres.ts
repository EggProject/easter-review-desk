import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
import { composeFile, type Stack } from "./stack.ts"

export const compose = (stack: Stack) => ["compose", "--env-file", stack.env, "-f", composeFile]

// Let Compose bind a directory owned by the test user instead of creating one as root.
export function dataFolder(stack: Stack) {
  const folder = stack.values.get("DATA_DIR")
  if (!folder) throw new Error("Missing test data folder")
  mkdirSync(folder, { recursive: true })
  return folder
}

// Use the running application's own flags, password file and identity code without exposing the database port.
const create = String.raw`
import { Effect, Schema } from "effect"
import { openIdentity } from "./apps/server/src/auth/open.ts"
import { runServerCommand } from "./apps/server/src/runtime/config.ts"
import { runMain } from "./apps/server/src/runtime/run-main.ts"
const { email, password, origin } = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  email: Schema.NonEmptyString, password: Schema.NonEmptyString, origin: Schema.URLFromString,
})))(await Bun.stdin.text())
const flags = (await Bun.file("/proc/1/cmdline").text()).split("\0").slice(2).filter(Boolean)
runMain(runServerCommand(flags, config => Effect.scoped(Effect.gen(function* () {
  const { auth } = yield* openIdentity(config, origin)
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
