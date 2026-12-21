import { randomBytes } from "node:crypto"
import { readFile, lstat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { parseEnvFile } from "../config/env-file.ts"
import { source } from "../paths.ts"
import { config } from "../settings.ts"
import { say } from "../terminal/report.ts"

export class SecretProblem extends Schema.TaggedError<SecretProblem>()("SecretProblem", {
  file: Schema.String,
  reason: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return `${this.file}: ${this.reason}`
  }
}

const mode = (value: number) => value.toString(8).padStart(3, "0")

const exists = (file: string) => Effect.tryPromise({
  try: () => lstat(file),
  catch: (cause) => cause,
}).pipe(Effect.option)

// Creates a secret file once; an existing one is never written again.
const create = (file: string, text: string) => Effect.tryPromise({
  try: () => writeFile(file, text, { mode: config.output.secretMode, flag: "wx" }),
  catch: (cause) => new SecretProblem({ file, reason: "nem hozható létre", cause }),
})

const readSecret = Effect.fnUntraced(function* (file: string, key: string) {
  const found = yield* exists(file)
  if (found._tag === "None" || !found.value.isFile()) {
    return yield* new SecretProblem({ file, reason: "a titok csak közönséges fájl lehet" })
  }
  const permissions = found.value.mode & 0o777
  if (permissions !== config.output.secretMode) {
    return yield* new SecretProblem({ file, reason: `a fájl módja ${mode(permissions)}, ${mode(config.output.secretMode)} kell (chmod ${mode(config.output.secretMode)})` })
  }
  const text = yield* Effect.tryPromise({ try: () => readFile(file, "utf8"), catch: (cause) => new SecretProblem({ file, reason: "nem olvasható", cause }) })
  const { values, problems } = parseEnvFile(text)
  if (problems.length > 0 || [...values.keys()].some((name) => name !== key)) {
    return yield* new SecretProblem({ file, reason: `csak a(z) ${key}=… sor lehet benne` })
  }
  return values.get(key) ?? ""
})

const localPassword = Effect.tryPromise({
  try: async () => parseEnvFile(await readFile(source("localResticEnv"), "utf8")).values.get("RESTIC_PASSWORD"),
  catch: (cause) => new SecretProblem({ file: source("localResticEnv"), reason: "nem olvasható", cause }),
})

export interface SecretFiles {
  readonly restic: string
  readonly tailscale: string
}

// The restic password is generated once and kept; the Tailscale auth key is filled in by hand.
export const ensureSecrets = Effect.fnUntraced(function* (directory: string) {
  const restic = join(directory, config.output.resticEnv)
  const tailscale = join(directory, config.output.tailscaleEnv)
  if ((yield* exists(restic))._tag === "None") {
    yield* create(restic, `RESTIC_PASSWORD=${randomBytes(config.output.passwordBytes).toString("hex")}\n`)
    yield* say(`Létrehozva: ${restic} (generált restic-jelszóval)`)
  }
  const password = yield* readSecret(restic, "RESTIC_PASSWORD")
  if (password === "") return yield* new SecretProblem({ file: restic, reason: "a RESTIC_PASSWORD üres" })
  if (password === (yield* localPassword)) {
    return yield* new SecretProblem({ file: restic, reason: "a RESTIC_PASSWORD a helyi fejlesztői jelszó, a NAS-ra nem kerülhet" })
  }
  if ((yield* exists(tailscale))._tag === "None") {
    yield* create(tailscale, "TS_AUTHKEY=\n")
    yield* say(`Létrehozva: ${tailscale}`)
  }
  const key = yield* readSecret(tailscale, "TS_AUTHKEY")
  if (!key.startsWith("tskey-")) {
    return yield* new SecretProblem({ file: tailscale, reason: "a TS_AUTHKEY= után írd be a Tailscale auth key-t (tskey-…)" })
  }
  return { restic, tailscale } satisfies SecretFiles
})
