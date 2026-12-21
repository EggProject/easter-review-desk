import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect, Layer, Predicate } from "effect"
import { runCli } from "./cli/command.ts"
import { errorText, exitCode } from "./cli/exit.ts"
import { Reach } from "./tailnet/reach.ts"
import { Prompt } from "./terminal/prompt.ts"
import { Report } from "./terminal/report.ts"

const services = Layer.mergeAll(BunServices.layer, Report.layer, Prompt.layer, Reach.layer)

BunRuntime.runMain(runCli(Bun.argv.slice(2)).pipe(
  Effect.catch((error) => Effect.sync(() => {
    // The CLI has already printed the usage and the reason of a wrong command line.
    if (!(Predicate.hasProperty(error, "_tag") && error._tag === "ShowHelp")) console.error(`Hiba: ${errorText(error)}`)
    process.exitCode = exitCode(error)
  })),
  Effect.provide(services),
), { disableErrorReporting: true })
