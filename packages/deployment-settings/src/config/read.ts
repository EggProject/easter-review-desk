import { realpath, readFile } from "node:fs/promises"
import { basename, dirname, join, sep } from "node:path"
import { Effect, Schema } from "effect"
import { Deployment, WorkRoot } from "../paths.ts"
import { parseEnvFile, type EnvProblem } from "./env-file.ts"
import { fieldProblem } from "./nas-config.ts"
import { isNasKey, type NasKey } from "./nas-fields.ts"
import { isSecretKey, secretRefusal } from "./secret-keys.ts"

export class ConfigInvalid extends Schema.TaggedError<ConfigInvalid>()("ConfigInvalid", {
  source: Schema.String,
  problems: Schema.Array(Schema.Struct({ key: Schema.String, message: Schema.String })),
}) {
  override get message() {
    return [`hibás beállítás: ${this.source}`, ...this.problems.map(({ key, message }) => `  ${key}: ${message}`)].join("\n")
  }
}

// Checks the KEY=value text of a settings file or of the settings stored on the NAS.
// Any subset of the keys may be present; a secret key, an unknown key or an invalid value is refused.
export const parseSettings = Effect.fnUntraced(function* (text: string, source: string) {
  const { config } = yield* Deployment
  const parsed = parseEnvFile(text)
  const problems: EnvProblem[] = [...parsed.problems]
  const values = new Map<NasKey, string>()
  for (const [key, value] of parsed.values) {
    if (isSecretKey(config, key)) problems.push({ key, message: secretRefusal })
    else if (!isNasKey(key)) problems.push({ key, message: "ismeretlen kulcs" })
    else {
      const problem = fieldProblem(config, key, value)
      if (problem === undefined) values.set(key, value)
      else problems.push({ key, message: problem })
    }
  }
  if (problems.length > 0) return yield* new ConfigInvalid({ source, problems })
  return values
})

// Reads the optional settings file, which lives outside the repository.
export const readSettingsFile = Effect.fnUntraced(function* (file: string) {
  const unreadable = () => new ConfigInvalid({ source: file, problems: [{ key: "fájl", message: "nem olvasható" }] })
  const { config, repositoryRoot } = yield* Deployment
  const root = yield* WorkRoot
  const [path, parent, temporary] = yield* Effect.tryPromise({
    try: () => Promise.all([realpath(file), realpath(dirname(file)), realpath(root)]),
    catch: unreadable,
  })
  // Both the supplied directory entry and its target must survive work-folder cleanup.
  const work = join(temporary, config.output.workFolder)
  if ([path, join(parent, basename(file))].some((entry) => entry === work || entry.startsWith(work + sep))) {
    return yield* new ConfigInvalid({ source: file, problems: [{ key: "fájl", message: "válassz a telepítő ideiglenes munkamappáján kívüli beállítófájlt" }] })
  }
  if (path.startsWith(repositoryRoot)) {
    return yield* new ConfigInvalid({ source: file, problems: [{ key: "fájl", message: "a repón kívül kell lennie" }] })
  }
  return yield* parseSettings(yield* Effect.tryPromise({ try: () => readFile(path, "utf8"), catch: unreadable }), file)
})
