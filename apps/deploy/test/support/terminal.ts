import { Deferred, Effect, Layer } from "effect"
import { InputClosed, Prompt } from "../../src/terminal/prompt.ts"
import { Report } from "../../src/terminal/report.ts"

// Scripted answers for the prompts and a record of every printed line.
export function terminal(answers: readonly string[]) {
  const queue = [...answers]
  const questions: string[] = []
  const lines: string[] = []
  const waiting: { pattern: RegExp; done: Deferred.Deferred<boolean> }[] = []
  const ask = (question: string) => Effect.suspend(() => {
    questions.push(question)
    const answer = queue.shift()
    return answer === undefined ? Effect.fail(new InputClosed({ question })) : Effect.succeed(answer)
  })
  const print = (text: string) => Effect.suspend(() => {
    lines.push(text)
    const matched = waiting.filter(({ pattern }) => pattern.test(text))
    return Effect.forEach(matched, ({ done }) => Deferred.succeed(done, true), { discard: true })
  })
  const layer = Layer.mergeAll(
    Layer.succeed(Prompt, Prompt.of({ line: ask, secret: ask })),
    Layer.succeed(Report, Report.of({ line: print, problem: print })),
  )
  // Completes when a printed line matches: the waiting fiber is then at its next step.
  const printed = (pattern: RegExp) => Effect.gen(function* () {
    if (lines.some((line) => pattern.test(line))) return
    const done = yield* Deferred.make<boolean>()
    waiting.push({ pattern, done })
    yield* Deferred.await(done)
  })
  return { layer, questions, lines, printed }
}
