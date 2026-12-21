import { Effect } from "effect"
import { Prompt } from "../terminal/prompt.ts"
import { say } from "../terminal/report.ts"

// One thing the operator does by hand: where, what to click or type, with the concrete values.
export interface Guide {
  readonly title: string
  readonly steps: readonly string[]
  readonly note?: string
}

export const instruct = Effect.fnUntraced(function* (guide: Guide) {
  yield* say("")
  yield* say(`Teendő: ${guide.title}`)
  for (const [index, step] of guide.steps.entries()) yield* say(`  ${String(index + 1)}. ${step}`)
  if (guide.note !== undefined) yield* say(`  ${guide.note}`)
})

// Waits until the operator answers: the step is done, or the answer the question names.
export const waitForOperator = (question: string) => Prompt.use((prompt) => prompt.line(question)).pipe(Effect.map((answer) => answer.trim()))
