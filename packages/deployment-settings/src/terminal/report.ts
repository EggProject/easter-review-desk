import { Console, Context, Effect, Layer } from "effect"
import type { Language } from "../report-event.ts"
import { formatReport } from "./format-report.ts"

export function reportError(language: Language, text: string) {
  console.error(formatReport(language, process.stderr.isTTY, process.env.NO_COLOR).error(text))
}

export class Report extends Context.Service<Report, {
  line(text: string): Effect.Effect<void>
  problem(text: string): Effect.Effect<void>
}>()("@easter-review-desk/deployment-settings/terminal/Report") {
  static forLanguage(language: Language) {
    const output = formatReport(language, process.stdout.isTTY, process.env.NO_COLOR)
    return Layer.succeed(Report, Report.of({
      line: (text) => Console.log(output.progress(text)),
      problem: (text) => Effect.sync(() => { reportError(language, text); }),
    }))
  }
}

export const say = (text: string) => Report.use((report) => report.line(text))
