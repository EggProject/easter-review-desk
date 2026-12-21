import { createInterface } from "node:readline"
import { confirm, input, password, select } from "@inquirer/prompts"
import { Context, Effect, Layer, Schema } from "effect"
import type { Language } from "../cli/command.ts"
import messages from "../cli/messages.json" with { type: "json" }
import { translate } from "../i18n/index.ts"

export class InputClosed extends Schema.TaggedError<InputClosed>()("InputClosed", { question: Schema.String }) {
  override get message() {
    return `nincs több bemenet a kérdésre: ${this.question.trim()}`
  }
}

type Answer = Effect.Effect<string, InputClosed>

export class Prompt extends Context.Service<Prompt, {
  line(question: string): Answer
  secret(question: string): Answer
  select(question: string, choices: readonly string[], initial?: string): Answer
  confirm(question: string): Answer
}>()("@easter-review-desk/deploy/terminal/Prompt") {
  static forLanguage(language: Language) {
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
      return Prompt.of({ line: ask, secret: ask, select: ask, confirm: ask })
    })))
  }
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
    confirm: (question) => ask(question, async (message, signal) => {
      const accepted = await confirm({
        message, default: false,
        theme: { keywords: { yes: text.yes, no: text.no, error: () => text.retry } },
      }, { signal })
      return accepted ? "igen" : "nem"
    }),
  })
}
