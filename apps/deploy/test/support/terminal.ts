import { translate } from "../../src/i18n/index.ts"
import { Deferred, Effect, Layer } from "effect"
import { InputClosed, Prompt } from "../../src/terminal/prompt.ts"
import { Report } from "../../src/terminal/report.ts"

// An answer, or a step that the operator does on the NAS before answering (it changes the fake DSM).
export type Answer = string | (() => string)

// Scripted answers for the prompts and a record of every question, answer and printed line, in order.
export function terminal(answers: readonly Answer[]) {
  const queue = [...answers]
  const questions: string[] = []
  const lines: string[] = []
  const transcript: string[] = []
  const english: string[] = []
  const waiting: { pattern: RegExp; done: Deferred.Deferred<boolean> }[] = []
  const ask = (hidden: boolean) => (question: string) => Effect.suspend(() => {
    questions.push(question)
    const next = queue.shift()
    if (next === undefined) return Effect.fail(new InputClosed({ question }))
    const answer = typeof next === "string" ? next : next()
    const display = hidden ? "******" : answer
    transcript.push(question + display)
    english.push(translate(question, "en") + display)
    return Effect.succeed(answer)
  })
  const print = (text: string) => Effect.suspend(() => {
    lines.push(text)
    transcript.push(text)
    english.push(translate(text, "en"))
    const matched = waiting.filter(({ pattern }) => pattern.test(text))
    return Effect.forEach(matched, ({ done }) => Deferred.succeed(done, true), { discard: true })
  })
  const layer = Layer.mergeAll(
    Layer.succeed(Prompt, Prompt.of({ line: ask(false), secret: ask(true), select: ask(false), confirm: ask(false) })),
    Layer.succeed(Report, Report.of({ line: print, problem: print })),
  )
  // Completes when a printed line matches: the waiting fiber is then at its next step.
  const printed = (pattern: RegExp) => Effect.gen(function* () {
    if (lines.some((line) => pattern.test(line))) return
    const done = yield* Deferred.make<boolean>()
    waiting.push({ pattern, done })
    yield* Deferred.await(done)
  })
  return { layer, questions, lines, transcript, english, printed, unanswered: () => queue.length }
}
