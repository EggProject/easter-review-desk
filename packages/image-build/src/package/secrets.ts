import { randomBytes } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Option, Schema } from "effect"
import { type Settings } from "@easter-review-desk/deployment-settings/deployment-settings"

export class SecretProblem extends Schema.TaggedError<SecretProblem>()("SecretProblem", {
  file: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `${this.file}: a titkos fájl nem hozható létre`
  }
}

const create = Effect.fnUntraced(function* (config: Settings, file: string, text: string) {
  yield* Effect.tryPromise({
    try: () => writeFile(file, text, { mode: config.output.secretMode, flag: "wx" }),
    catch: (cause) => new SecretProblem({ file, cause }),
  })
  return file
})

export interface NewSecrets {
  readonly files: readonly string[]
  readonly resticPassword: Option.Option<string>
}

// Generates in the work folder only the secrets the NAS project folder does not hold yet. An existing secret on
// the NAS is never generated again, so it is never uploaded again or replaced.
export const createMissingSecrets = Effect.fnUntraced(function* (config: Settings, folder: string, present: readonly string[]) {
  const generated = () => randomBytes(config.output.passwordBytes).toString("hex")
  const missing = (name: string) => !present.includes(name)
  const files: string[] = []
  if (missing(config.output.authEnv)) {
    files.push(yield* create(config, join(folder, config.output.authEnv), `BETTER_AUTH_SECRET=${generated()}\n`))
  }
  let resticPassword = Option.none<string>()
  if (missing(config.output.resticEnv)) {
    const password = generated()
    files.push(yield* create(config, join(folder, config.output.resticEnv), `RESTIC_PASSWORD=${password}\n`))
    resticPassword = Option.some(password)
  }
  // Empty key file: the user writes the Tailscale auth key into it on the NAS; the installer never takes a key.
  if (missing(config.output.tailscaleEnv)) {
    files.push(yield* create(config, join(folder, config.output.tailscaleEnv), "TS_AUTHKEY=\nTS_AUTHKEY2=\n"))
  }
  if (missing(config.output.postgresPassword)) {
    files.push(yield* create(config, join(folder, config.output.postgresPassword), generated()))
  }
  return { files, resticPassword } satisfies NewSecrets
})
