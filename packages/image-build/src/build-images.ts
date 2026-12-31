import { randomUUID } from "node:crypto"
import { Effect, Schema } from "effect"
import { bunImage, Deployment, nasFields } from "@easter-review-desk/deployment-settings/deployment-settings"
import { checkImages } from "./package/images.ts"

export const buildImagesForCheck = Effect.gen(function* () {
  const { config } = yield* Deployment
  const { APP_IMAGE, BACKUP_IMAGE, PLATFORM, RESTIC_BASE_IMAGE } = nasFields
  const settings = yield* Schema.decodeUnknownEffect(Schema.Struct({
    APP_IMAGE, BACKUP_IMAGE, PLATFORM, BUN_IMAGE: bunImage(config), RESTIC_BASE_IMAGE,
  }))(config.defaults)
  yield* checkImages(settings, "check-" + randomUUID())
})
