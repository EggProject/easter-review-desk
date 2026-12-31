import { Effect } from "effect"
import { Deployment } from "../paths.ts"
import { Prompt } from "../terminal/prompt.ts"
import { say } from "../terminal/report.ts"
import { defaultFor } from "./defaults.ts"
import { fieldProblem } from "./nas-config.ts"
import { choices, type NasKey } from "./nas-fields.ts"

export interface Answers {
  readonly values: ReadonlyMap<NasKey, string>
  readonly asked: ReadonlySet<NasKey>
}

// Asks one key until the answer passes the key's check. An empty answer takes the offered default.
export const askValue = Effect.fnUntraced(function* (key: NasKey, known: ReadonlyMap<NasKey, string>) {
  const { config, keyHelp } = yield* Deployment
  const prompt = yield* Prompt
  const offered = defaultFor(config, key, known)
  yield* say("")
  for (const line of keyHelp(key)) yield* say(line)
  for (;;) {
    const question = `${key}${offered === undefined ? "" : ` [${offered}]`}: `
    const answer = (yield* (key === "ACCESS" || key === "PLATFORM"
      ? prompt.select(question, choices[key], offered)
      : prompt.line(question))).trim()
    const value = answer === "" ? offered ?? "" : answer
    const problem = fieldProblem(config, key, value)
    if (problem === undefined) return value
    yield* say(`Hibás érték, ${key}: ${problem}. Add meg újra.`)
  }
})

// Asks, in order, every key of the list that the known values lack.
export const askMissing = Effect.fnUntraced(function* (keys: readonly NasKey[], known: ReadonlyMap<NasKey, string>, asked: ReadonlySet<NasKey> = new Set()) {
  const values = new Map(known)
  const answered = new Set(asked)
  for (const key of keys) {
    if (values.has(key)) continue
    values.set(key, yield* askValue(key, values))
    answered.add(key)
  }
  return { values, asked: answered } satisfies Answers
})
