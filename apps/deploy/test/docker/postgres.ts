import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { composeFile, type Stack } from "./stack.ts"

export const compose = (stack: Stack) => ["compose", "--env-file", stack.env, "-f", composeFile]

// Use the running application's own flags, password file and identity code without exposing the database port.
const create = String.raw`
import { Effect, Schema } from "effect"
import { openIdentity } from "@easter-review-desk/identity/identity"
import { config as settings } from "./src/config.ts"
import { runServerCommand } from "./src/runtime/config.ts"
import { runMain } from "./src/runtime/run-main.ts"
const { email, password, origin } = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  email: Schema.NonEmptyString, password: Schema.NonEmptyString, origin: Schema.URLFromString,
})))(await Bun.stdin.text())
const flags = (await Bun.file("/proc/1/cmdline").text()).split("\0").slice(2).filter(Boolean)
runMain(runServerCommand(flags, config => Effect.scoped(Effect.gen(function* () {
  const { auth } = yield* openIdentity(config, origin, settings)
  yield* Effect.promise(() => auth.api.createUser({ body: { email, password, name: "Reader", role: "admin" } }))
}))))
`

export function seedReader(stack: Stack) {
  const reader = { email: randomUUID() + "@example.invalid", password: randomUUID() }
  execFileSync("docker", [...compose(stack), "exec", "-T", "app", "bun", "--cwd", "apps/server", "-e", create], {
    env: stack.environment, input: JSON.stringify({ ...reader, origin: stack.desk }),
  })
  return reader
}
