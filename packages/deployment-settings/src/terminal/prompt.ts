import { Context, Effect, Schema } from "effect"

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
}>()("@easter-review-desk/deployment-settings/terminal/Prompt") {}
