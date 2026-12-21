import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { command } from "./cli/command.ts"
import { errorText, exitCode } from "./cli/exit.ts"
import { deploy } from "./deploy/run.ts"
import { config } from "./settings.ts"
import { Reach } from "./tailnet/reach.ts"
import { Prompt } from "./terminal/prompt.ts"
import { Report, reportError } from "./terminal/report.ts"

const { language, operation } = command(Bun.argv.slice(2), process.env[config.configVariable])
if (operation.kind === "print") console.log(operation.text)
else if (operation.kind === "error") {
  reportError(language, operation.text)
  process.exitCode = operation.code
} else {
  const services = Layer.mergeAll(BunServices.layer, Report.forLanguage(language), Prompt.forLanguage(language), Reach.layer)
  BunRuntime.runMain(deploy(operation.options).pipe(
    Effect.catch((error) => Effect.sync(() => {
      reportError(language, errorText(error))
      process.exitCode = exitCode(error)
    })),
    Effect.provide(services),
  ), { disableErrorReporting: true })
}
