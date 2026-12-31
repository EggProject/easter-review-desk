import { createInterface } from "node:readline"
import { input, password, select } from "@inquirer/prompts"
import { Effect, Layer } from "effect"
import { InputClosed, Prompt } from "./prompt.ts"
import type { Language } from "../report-event.ts"
import messages from "../cli/messages.json" with { type: "json" }
import { translate } from "../i18n/index.ts"

export function promptLayer(language: Language) {
  if (process.stdin.isTTY) return Layer.succeed(Prompt, interactive(language))
  // Buffer piped answers, even when multiple lines arrive before the first question.
  return Layer.effect(Prompt, Effect.acquireRelease(
    Effect.sync(() => createInterface({ input: process.stdin, terminal: false })),
    (reader) => Effect.sync(() => { reader.close() }),
  ).pipe(Effect.map((reader) => {
    const lines = reader[Symbol.asyncIterator]()
    const ask = (question: string) => Effect.tryPromise({
      try: async () => {
        process.stdout.write(translate(question, language))
        const next = await lines.next()
        if (next.done === true) throw new Error("closed")
        return next.value
      },
      catch: () => new InputClosed({ question }),
    })
    return Prompt.of({ line: ask, secret: ask, select: ask })
  })))
}

function interactive(language: Language) {
  const text = messages[language]
  const ask = (question: string, read: (message: string, signal: AbortSignal) => Promise<string>) =>
    Effect.tryPromise({
      try: (signal) => read(translate(question, language).trimEnd(), signal),
      catch: () => new InputClosed({ question }),
    })
  return Prompt.of({
    line: (question) => ask(question, (message, signal) => input({ message }, { signal })),
    secret: (question) => ask(question, (message, signal) =>
      password({ message, toggleMask: false, theme: { style: { maskedText: "" } } }, { signal })),
    select: (question, choices, initial) => ask(question, (message, signal) =>
      select<string>({
        message, choices, ...(initial !== undefined && { default: initial }),
        theme: { style: { keysHelpTip: () => text.select } },
      }, { signal })),
  })
}
