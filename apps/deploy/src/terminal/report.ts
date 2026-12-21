import { Console, Context, Effect, Layer } from "effect"

// The progress lines and problems the commands print. Secrets are never passed here.
export class Report extends Context.Service<Report, {
  line(text: string): Effect.Effect<void>
  problem(text: string): Effect.Effect<void>
}>()("@easter-review-desk/deploy/terminal/Report") {
  static readonly layer = Layer.succeed(Report, Report.of({
    line: (text) => Console.log(text),
    problem: (text) => Console.error(text),
  }))
}

export const say = (text: string) => Report.use((report) => report.line(text))
