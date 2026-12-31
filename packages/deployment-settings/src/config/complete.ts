import { Effect } from "effect"
import { Deployment } from "../paths.ts"
import { say } from "../terminal/report.ts"
import { askValue, type Answers } from "./ask.ts"
import { validateNasConfig } from "./nas-config.ts"
import { isNasKey } from "./nas-fields.ts"
import { ConfigInvalid } from "./read.ts"

// Checks the complete settings together. A problem of an asked key is shown and the key is asked again;
// a problem of a key from the settings file or the NAS stops the command with the key's name.
export const completeSettings = Effect.fnUntraced(function* (answers: Answers, source: string) {
  const { config } = yield* Deployment
  const values = new Map(answers.values)
  for (;;) {
    const result = validateNasConfig(config, values)
    if (result._tag === "Valid") return result.config
    const keys = result.problems.flatMap(({ key }) => isNasKey(key) && answers.asked.has(key) ? [key] : [])
    if (keys.length !== result.problems.length) return yield* new ConfigInvalid({ source, problems: result.problems })
    for (const [index, key] of keys.entries()) {
      yield* say(`Hibás érték, ${key}: ${result.problems[index]?.message ?? ""}. Add meg újra.`)
      values.delete(key)
      values.set(key, yield* askValue(key, values))
    }
  }
})
