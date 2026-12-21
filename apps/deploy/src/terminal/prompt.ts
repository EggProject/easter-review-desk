import { createInterface } from "node:readline"
import { Writable } from "node:stream"
import { Context, Effect, Layer, Schema } from "effect"

export class InputClosed extends Schema.TaggedError<InputClosed>()("InputClosed", { question: Schema.String }) {
  override get message() {
    return `nincs több bemenet a kérdésre: ${this.question.trim()}`
  }
}

// Asks the operator on the terminal. A secret answer is not echoed and is never stored.
export class Prompt extends Context.Service<Prompt, {
  line(question: string): Effect.Effect<string, InputClosed>
  secret(question: string): Effect.Effect<string, InputClosed>
}>()("@easter-review-desk/deploy/terminal/Prompt") {
  static readonly layer = Layer.effect(Prompt, Effect.acquireRelease(Effect.sync(() => {
    let muted = false
    const output = new Writable({
      write(chunk: Uint8Array, _encoding, done) {
        if (!muted) process.stdout.write(chunk)
        done()
      },
    })
    // The async iterator buffers lines, so answers piped in before a question are not lost.
    const reader = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY })
    const lines = reader[Symbol.asyncIterator]()
    const ask = (question: string, hidden: boolean) => Effect.tryPromise({
      try: async () => {
        process.stdout.write(question)
        muted = hidden
        try {
          const next = await lines.next()
          if (next.done === true) throw new Error("closed")
          return next.value
        } finally {
          muted = false
          if (hidden) process.stdout.write("\n")
        }
      },
      catch: () => new InputClosed({ question }),
    })
    return {
      service: Prompt.of({ line: (question) => ask(question, false), secret: (question) => ask(question, true) }),
      close: () => { reader.close() },
    }
  }), ({ close }) => Effect.sync(close)).pipe(Effect.map(({ service }) => service)))
}
