import { randomUUID } from "node:crypto"
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect, Layer, Schema } from "effect"
import { nasFields } from "./src/config/nas-fields.ts"
import { checkImages } from "./src/package/images.ts"
import { config } from "./src/settings.ts"
import { Report } from "./src/terminal/report.ts"

const { APP_IMAGE, BACKUP_IMAGE, PLATFORM, BUN_IMAGE, RESTIC_BASE_IMAGE } = nasFields
const settings = Schema.decodeUnknownSync(Schema.Struct({ APP_IMAGE, BACKUP_IMAGE, PLATFORM, BUN_IMAGE, RESTIC_BASE_IMAGE }))(config.defaults)

BunRuntime.runMain(checkImages(settings, `check-${randomUUID()}`).pipe(
  Effect.provide(Layer.mergeAll(BunServices.layer, Report.forLanguage("en"))),
))
