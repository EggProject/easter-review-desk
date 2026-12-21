import { realpath, readFile } from "node:fs/promises"
import { repositoryRoot } from "../paths.ts"
import { Effect, Schema } from "effect"
import { parseEnvFile } from "./env-file.ts"
import { validateNasConfig } from "./nas-config.ts"

export class ConfigInvalid extends Schema.TaggedError<ConfigInvalid>()("ConfigInvalid", {
  file: Schema.String,
  problems: Schema.Array(Schema.Struct({ key: Schema.String, message: Schema.String })),
}) {
  override get message() {
    return [`a NAS-beállítófájl hibás: ${this.file}`, ...this.problems.map(({ key, message }) => `  ${key}: ${message}`)].join("\n")
  }
}

// Reads and checks the NAS settings file that lives outside the repository.
export const readNasConfig = Effect.fnUntraced(function* (file: string) {
  const path = yield* Effect.tryPromise({
    try: () => realpath(file),
    catch: () => new ConfigInvalid({ file, problems: [{ key: "fájl", message: "nem olvasható" }] }),
  })
  if (path.startsWith(repositoryRoot)) {
    return yield* new ConfigInvalid({ file, problems: [{ key: "fájl", message: "a repón kívül kell lennie" }] })
  }
  const text = yield* Effect.tryPromise({
    try: () => readFile(path, "utf8"),
    catch: () => new ConfigInvalid({ file, problems: [{ key: "fájl", message: "nem olvasható" }] }),
  })
  const { values, problems } = parseEnvFile(text)
  const result = validateNasConfig(values)
  if (problems.length > 0 || result._tag === "Invalid") {
    return yield* new ConfigInvalid({ file, problems: [...problems, ...(result._tag === "Invalid" ? result.problems : [])] })
  }
  return result.config
})
