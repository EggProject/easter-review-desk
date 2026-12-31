import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { Report } from "@easter-review-desk/deployment-settings/deployment-settings"
import { buildImagesForCheck } from "@easter-review-desk/image-build/image-build"
import { deploymentLayer } from "./operations.ts"

BunRuntime.runMain(buildImagesForCheck.pipe(
  Effect.provide(Layer.mergeAll(BunServices.layer, deploymentLayer, Report.forLanguage("en"))),
))
