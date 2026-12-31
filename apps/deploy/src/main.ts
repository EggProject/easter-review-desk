import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { command, deploy, errorText, exitCode, promptLayer, reportError } from "@easter-review-desk/deployment-settings/cli"
import { Report } from "@easter-review-desk/deployment-settings/deployment-settings"
import { imageBuild } from "@easter-review-desk/image-build/image-build"
import { Reach, upgradeChecks } from "@easter-review-desk/upgrade-checks/upgrade-checks"
import { config, deploymentLayer } from "./operations.ts"

const { language, operation } = command(config, Bun.argv.slice(2), process.env[config.configVariable])
if (operation.kind === "print") console.log(operation.text)
else if (operation.kind === "error") {
  reportError(language, operation.text)
  process.exitCode = operation.code
} else {
  const services = Layer.mergeAll(BunServices.layer, deploymentLayer, Report.forLanguage(language), promptLayer(language), Reach.layer)
  BunRuntime.runMain(deploy(operation.options, imageBuild, upgradeChecks).pipe(
    Effect.catch((error) => Effect.sync(() => {
      reportError(language, errorText(error))
      process.exitCode = exitCode(error)
    })),
    Effect.provide(services),
  ), { disableErrorReporting: true })
}
