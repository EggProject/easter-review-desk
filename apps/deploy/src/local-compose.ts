import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { Report, startLocal } from "@easter-review-desk/deployment-settings/deployment-settings"
import { localBuilder } from "@easter-review-desk/image-build/image-build"

BunRuntime.runMain(startLocal(localBuilder, Bun.argv.slice(2)).pipe(
  Effect.provide(Layer.mergeAll(BunServices.layer, Report.forLanguage("en"))),
))
