import { styleText } from "node:util"
import { Console, Context, Effect, Layer } from "effect"
import type { Language } from "../cli/command.ts"
import messages from "../cli/messages.json" with { type: "json" }
import { translate } from "../i18n/index.ts"

function progress(language: Language, text: string) {
  const line = translate(text, language)
  if (!process.stdout.isTTY || process.env.NO_COLOR !== undefined) return line
  if (text.startsWith("Teendő:")) return styleText("cyan", line)
  if (/^(Figyelem|Hibás érték|Innen még nem érhető el)/.test(text)) return styleText("yellow", line)
  if (/^(Kész:|Ellenőrzés kész|Tailscale: mindkét cím)/.test(text)) return styleText("green", line)
  return line
}

export function reportError(language: Language, text: string) {
  const message = `${messages[language].error}: ${translate(text, language)}`
  console.error(process.stderr.isTTY && process.env.NO_COLOR === undefined
    ? styleText("red", message, { stream: process.stderr })
    : message)
}

export class Report extends Context.Service<Report, {
  line(text: string): Effect.Effect<void>
  problem(text: string): Effect.Effect<void>
}>()("@easter-review-desk/deploy/terminal/Report") {
  static forLanguage(language: Language) {
    return Layer.succeed(Report, Report.of({
      line: (text) => Console.log(progress(language, text)),
      problem: (text) => Effect.sync(() => { reportError(language, text); }),
    }))
  }
}

export const say = (text: string) => Report.use((report) => report.line(text))
